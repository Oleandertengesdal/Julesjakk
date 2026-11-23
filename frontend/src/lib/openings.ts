/**
 * Norwegian names for the opening families people meet most. The list itself (Lichess's) is in English;
 * a family not named here is shown in English, as most Norwegian chess books do for rarer openings.
 */
const NORWEGIAN: Record<string, string> = {
  'Sicilian Defense': 'Siciliansk',
  'French Defense': 'Fransk',
  'Caro-Kann Defense': 'Caro-Kann',
  'Italian Game': 'Italiensk parti',
  'Ruy Lopez': 'Spansk parti',
  'Scotch Game': 'Skotsk parti',
  'Four Knights Game': 'Firespringerspill',
  'Three Knights Opening': 'Trespringerspill',
  'Petrov\'s Defense': 'Russisk parti',
  'Philidor Defense': 'Philidors forsvar',
  'Vienna Game': 'Wienerparti',
  'King\'s Gambit': 'Kongegambit',
  'King\'s Gambit Accepted': 'Antatt kongegambit',
  'King\'s Gambit Declined': 'Avslått kongegambit',
  'Bishop\'s Opening': 'Løperåpning',
  'Center Game': 'Sentrumsparti',
  'Danish Gambit': 'Dansk gambit',
  'Ponziani Opening': 'Ponziani',
  'King\'s Pawn Game': 'Kongebondespill',
  'King\'s Knight Opening': 'Kongespringeråpning',
  'Scandinavian Defense': 'Skandinavisk',
  'Alekhine Defense': 'Aljekhins forsvar',
  'Pirc Defense': 'Pirc',
  'Modern Defense': 'Moderne forsvar',
  'Queen\'s Gambit': 'Dronninggambit',
  'Queen\'s Gambit Declined': 'Avslått dronninggambit',
  'Queen\'s Gambit Accepted': 'Antatt dronninggambit',
  'Slav Defense': 'Slavisk',
  'Semi-Slav Defense': 'Semislavisk',
  'Queen\'s Pawn Game': 'Dronningbondespill',
  'Indian Defense': 'Indisk forsvar',
  'King\'s Indian Defense': 'Kongeindisk',
  'King\'s Indian Attack': 'Kongeindisk angrep',
  'Queen\'s Indian Defense': 'Dronningindisk',
  'Nimzo-Indian Defense': 'Nimzoindisk',
  'Bogo-Indian Defense': 'Bogoindisk',
  'Grünfeld Defense': 'Grünfeld',
  'Benoni Defense': 'Benoni',
  'Dutch Defense': 'Hollandsk',
  'Catalan Opening': 'Katalansk',
  'English Opening': 'Engelsk åpning',
  'Réti Opening': 'Réti',
  'Zukertort Opening': 'Zukertort',
  'Bird Opening': 'Birds åpning',
  'Trompowsky Attack': 'Trompowsky',
  'Owen Defense': 'Owens forsvar',
  'Nimzowitsch Defense': 'Nimzowitsch\' forsvar',
  'Elephant Gambit': 'Elefantgambit',
  'Englund Gambit': 'Englunds gambit',
  'Polish Opening': 'Polsk åpning',
  'Hungarian Opening': 'Ungarsk åpning',
  'Van\'t Kruijs Opening': 'Van \'t Kruijs',
  'Mieses Opening': 'Mieses',
  'Saragossa Opening': 'Saragossa',
  'Grob Opening': 'Grob',
  'Amar Opening': 'Amar',
  'Ware Opening': 'Ware',
  'Clemenz Opening': 'Clemenz',
  'Barnes Opening': 'Barnes',
  'Kadas Opening': 'Kadas',
  'Sodium Attack': 'Natriumangrepet',
};

/** The name to show first: Norwegian when there is one. */
export function openingTitle(family: string): string {
  return NORWEGIAN[family] ?? family;
}

/** The English name, when it differs from what {@link openingTitle} shows. */
export function openingSubtitle(family: string): string | null {
  return NORWEGIAN[family] ? family : null;
}

/** A variation's part after the colon, e.g. "Najdorf Variation" of "Sicilian Defense: Najdorf Variation". */
export function variationName(name: string): string {
  const colon = name.indexOf(':');
  return colon < 0 ? 'Hovedvarianten' : name.slice(colon + 1).trim();
}

export function openingPath(family: string): string {
  return `/apninger/${encodeURIComponent(family)}`;
}
