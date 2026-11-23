package no.sjakkportal.opening;

import jakarta.validation.constraints.Size;
import no.sjakkportal.rating.TimeCategory;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Validated
public class OpeningController {

    private final OpeningService openings;

    public OpeningController(OpeningService openings) {
        this.openings = openings;
    }

    @GetMapping("/api/openings")
    OpeningService.Overview overview(@RequestParam(required = false) TimeCategory category) {
        return openings.overview(category);
    }

    /** The family is the opening name before the colon, e.g. {@code Sicilian Defense}. */
    @GetMapping("/api/openings/family")
    OpeningService.FamilyDetail family(@RequestParam @Size(min = 1, max = 200) String name,
                                       @RequestParam(required = false) TimeCategory category) {
        return openings.family(name, category);
    }
}
