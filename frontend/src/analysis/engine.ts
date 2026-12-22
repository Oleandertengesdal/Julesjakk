import { Chess, validateFen } from 'chess.js';
import { parseBestMove, parseInfo, toWhitePovScore, type Score } from './uci';

/** A line-based connection to a UCI engine: a browser Worker, or the Node build in tests. */
export interface EngineTransport {
  send(command: string): void;
  onLine(handler: (line: string) => void): void;
}

/** One line of play the engine considers, scored from White's side. */
export interface EngineLine {
  score: Score;
  pv: string[];
}

export interface EngineResult {
  /** White's point of view. */
  score: Score;
  best: string | null;
  pv: string[];
  depth: number;
  /** The top lines, best first (for the side to move). One unless several were asked for. */
  lines: EngineLine[];
}

/** Sent each time every requested line has been searched to a new depth. */
export interface EngineUpdate {
  depth: number;
  lines: EngineLine[];
}

export interface Search {
  /** The final result, or null when the search was cancelled. */
  result: Promise<EngineResult | null>;
  /** Stops the search (or takes it out of the queue). It reports nothing more afterwards. */
  cancel(): void;
}

interface Job {
  fen: string;
  depth: number;
  lines: number;
  /** min(lines, legal moves): how many lines the engine will actually report. */
  expected: number;
  onUpdate: (update: EngineUpdate) => void;
  resolve: (result: EngineResult | null) => void;
  reject: (error: Error) => void;
  cancelled: boolean;
  found: (EngineLine & { depth: number })[];
  reportedDepth: number;
}

/**
 * Drives one engine instance. Requests are queued and run one at a time, because a UCI engine
 * answers whatever position it was last given: interleaving two searches would mix up the answers.
 * Positions are validated before they reach the engine, which does not survive malformed input.
 */
export class EngineDriver {
  private readonly queue: Job[] = [];
  private current: Job | null = null;
  private readonly ready: Promise<void>;
  private markReady: () => void = () => {};

  constructor(private readonly transport: EngineTransport) {
    this.ready = new Promise((resolve) => {
      this.markReady = resolve;
    });
    transport.onLine((line) => this.handle(String(line)));
    transport.send('uci');
    transport.send('isready');
  }

  /** The best move and score of one position, with the runners-up when more than one line is asked for. */
  evaluate(fen: string, depth: number, lines = 1): Promise<EngineResult> {
    return new Promise((resolve, reject) => {
      this.enqueue(fen, depth, lines, () => {}, (result) => resolve(result as EngineResult), reject);
    });
  }

  /**
   * The top {@code lines} lines of a position, reported after every completed depth. Cancel it when the
   * position changes: the engine stops at once and the next search starts.
   */
  analyse(fen: string, { depth, lines }: { depth: number; lines: number }, onUpdate: (update: EngineUpdate) => void): Search {
    let job: Job | null = null;
    const result = new Promise<EngineResult | null>((resolve, reject) => {
      job = this.enqueue(fen, depth, lines, onUpdate, resolve, reject);
    });
    return { result, cancel: () => job && this.cancel(job) };
  }

  private enqueue(fen: string, depth: number, lines: number, onUpdate: Job['onUpdate'], resolve: Job['resolve'], reject: Job['reject']): Job {
    const job: Job = { fen, depth, lines: Math.max(1, Math.min(5, Math.floor(lines))), expected: 1, onUpdate, resolve, reject,
      cancelled: false, found: [], reportedDepth: 0 };
    this.queue.push(job);
    void this.ready.then(() => this.next());
    return job;
  }

  private cancel(job: Job): void {
    if (job.cancelled) return;
    job.cancelled = true;
    const queued = this.queue.indexOf(job);
    if (queued >= 0) {
      this.queue.splice(queued, 1);
      job.resolve(null);
    } else if (this.current === job) {
      this.transport.send('stop');
    }
  }

  private next(): void {
    if (this.current) return;
    const job = this.queue.shift();
    if (!job) return;

    const check = validateFen(job.fen ?? '');
    if (!check.ok || /[\r\n;]/.test(job.fen)) {
      job.reject(new Error(`Ugyldig stilling: ${check.error ?? 'ulovlige tegn'}`));
      this.next();
      return;
    }
    // Finished positions are answered here: engines differ in how (and whether) they reply to them.
    const chess = new Chess(job.fen);
    if (chess.isCheckmate() || chess.isStalemate()) {
      const sideToMove = chess.turn();
      const score: Score = chess.isStalemate() ? { cp: 0 } : { mate: sideToMove === 'w' ? -0 : 0 };
      job.resolve({ score, best: null, pv: [], depth: 0, lines: [] });
      this.next();
      return;
    }
    job.expected = Math.min(job.lines, chess.moves().length);
    this.current = job;
    this.transport.send(`setoption name MultiPV value ${job.lines}`);
    this.transport.send(`position fen ${job.fen}`);
    this.transport.send(`go depth ${Math.max(1, Math.min(30, Math.floor(job.depth)))}`);
  }

  private handle(line: string): void {
    if (line === 'readyok') {
      this.markReady();
      return;
    }
    const job = this.current;
    if (!job) return;
    const sideToMove = job.fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const info = parseInfo(line);
    if (info) {
      if (info.multipv > job.expected) return;
      job.found[info.multipv - 1] = { score: toWhitePovScore(info.score, sideToMove), pv: info.pv, depth: info.depth };
      const complete = job.found.length === job.expected && job.found.every((l) => l && l.depth === info.depth);
      if (complete && info.depth > job.reportedDepth && !job.cancelled) {
        job.reportedDepth = info.depth;
        job.onUpdate({ depth: info.depth, lines: job.found.map(({ score, pv }) => ({ score, pv })) });
      }
      return;
    }
    const best = parseBestMove(line);
    if (best === undefined) return;
    this.current = null;
    if (job.cancelled) {
      job.resolve(null);
    } else {
      const lines = job.found.filter(Boolean).map(({ score, pv }) => ({ score, pv }));
      const top = lines[0] ?? { score: { cp: 0 }, pv: [] };
      job.resolve({ score: top.score, best, pv: top.pv, depth: job.found[0]?.depth ?? 0, lines });
    }
    this.next();
  }
}

/** Starts the engine as a Web Worker. The single-threaded build needs no cross-origin isolation. */
export function createBrowserEngine(): { driver: EngineDriver; terminate: () => void } {
  const file = globalThis.crossOriginIsolated ? 'stockfish-19-lite.js' : 'stockfish-19-lite-single.js';
  const worker = new Worker(`/stockfish/${file}`);
  let handler: (line: string) => void = () => {};
  worker.onmessage = (event: MessageEvent) => handler(String(event.data));
  const driver = new EngineDriver({ send: (command) => worker.postMessage(command), onLine: (h) => { handler = h; } });
  return { driver, terminate: () => worker.terminate() };
}
