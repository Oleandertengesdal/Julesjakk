package no.sjakkportal.user;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import no.sjakkportal.security.CurrentUser;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/users")
public class UserController {

    private final UserService userService;

    public UserController(UserService userService) {
        this.userService = userService;
    }

    @GetMapping("/me")
    UserView me(@AuthenticationPrincipal CurrentUser currentUser) {
        return userService.view(currentUser.id());
    }

    /** {@code null} leaves a field unchanged; an empty string removes the link. */
    record AccountsRequest(@Pattern(regexp = "|[A-Za-z0-9_-]{2,50}") String lichessUsername,
                           @Pattern(regexp = "|[A-Za-z0-9_-]{2,50}") String chessComUsername) {
    }

    @PutMapping("/me/accounts")
    UserView linkAccounts(@Valid @RequestBody AccountsRequest body, @AuthenticationPrincipal CurrentUser currentUser) {
        return userService.linkAccounts(currentUser.id(), body.lichessUsername(), body.chessComUsername());
    }

    /** The name others see. Usernames are changed by an admin (AdminController). */
    record ProfileRequest(@Size(max = 1000) String displayName) {
    }

    @PutMapping("/me/profile")
    UserView updateProfile(@Valid @RequestBody ProfileRequest body, @AuthenticationPrincipal CurrentUser currentUser) {
        return userService.updateProfile(currentUser.id(), currentUser.id(), null, body.displayName());
    }

    /** Admins also see disabled accounts, so they can enable them again. */
    @GetMapping
    List<UserView> list(@AuthenticationPrincipal CurrentUser currentUser) {
        return userService.list(currentUser.isAdmin());
    }

    @GetMapping("/{id}")
    UserView one(@PathVariable long id) {
        return userService.view(id);
    }
}
