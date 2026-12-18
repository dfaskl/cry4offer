package com.jobtracker.careerflow.web;

import com.jobtracker.careerflow.database.ConfigReminderService;
import com.jobtracker.careerflow.database.ConfigReminderService.ReminderDisabledException;
import com.jobtracker.careerflow.database.LegacyReadService.LegacyUser;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/poc/reminders")
public class ReminderController {
    private static final Logger LOGGER = LoggerFactory.getLogger(ReminderController.class);

    private final AuthController authController;
    private final ConfigReminderService reminderService;

    public ReminderController(AuthController authController, ConfigReminderService reminderService) {
        this.authController = authController;
        this.reminderService = reminderService;
    }

    @GetMapping("/pending")
    public ResponseEntity<?> pending(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token
    ) {
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            return ok(reminderService.pendingForUser(user.get().email()));
        } catch (ReminderDisabledException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, exception.getMessage());
        } catch (Exception exception) {
            LOGGER.warn("Failed to load pending config reminders", exception);
            return error(HttpStatus.SERVICE_UNAVAILABLE, "提醒服务暂时不可用");
        }
    }

    @PostMapping("/acknowledge")
    public ResponseEntity<?> acknowledge(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token,
        @RequestBody(required = false) AcknowledgeRequest body,
        HttpServletRequest request
    ) {
        if (!RequestOriginPolicy.isSameOrigin(request)) return error(HttpStatus.FORBIDDEN, "请求来源无效");
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            boolean all = body == null || Boolean.TRUE.equals(body.all()) || body.id() == null;
            return ok(reminderService.acknowledge(user.get().email(), body == null ? null : body.id(), all));
        } catch (ReminderDisabledException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, exception.getMessage());
        } catch (Exception exception) {
            LOGGER.warn("Failed to acknowledge config reminder", exception);
            return error(HttpStatus.SERVICE_UNAVAILABLE, "提醒服务暂时不可用");
        }
    }

    private ResponseEntity<?> ok(Object body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    private ResponseEntity<Map<String, String>> error(HttpStatus status, String message) {
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).body(Map.of("message", message));
    }

    public record AcknowledgeRequest(Long id, Boolean all) {}
}
