package com.jobtracker.careerflow.web;

import com.jobtracker.careerflow.database.GroupService;
import com.jobtracker.careerflow.database.GroupService.GroupConflictException;
import com.jobtracker.careerflow.database.GroupService.GroupDisabledException;
import com.jobtracker.careerflow.database.GroupService.GroupForbiddenException;
import com.jobtracker.careerflow.database.GroupService.GroupNotFoundException;
import com.jobtracker.careerflow.database.GroupService.GroupValidationException;
import com.jobtracker.careerflow.database.LegacyReadService.LegacyUser;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/poc/groups")
public class GroupController {
    private static final Logger LOGGER = LoggerFactory.getLogger(GroupController.class);

    private final AuthController authController;
    private final GroupService groupService;

    public GroupController(AuthController authController, GroupService groupService) {
        this.authController = authController;
        this.groupService = groupService;
    }

    @GetMapping
    public ResponseEntity<?> overview(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token,
        @RequestParam(value = "q", required = false) String query
    ) {
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            return ok(groupService.overview(user.get().email(), query));
        } catch (Exception exception) {
            return mapException("overview", exception);
        }
    }

    @PostMapping
    public ResponseEntity<?> createGroup(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token,
        @RequestBody(required = false) CreateGroupRequest body,
        HttpServletRequest request
    ) {
        if (!RequestOriginPolicy.isSameOrigin(request)) return error(HttpStatus.FORBIDDEN, "请求来源无效");
        if (body == null || body.name() == null) return error(HttpStatus.BAD_REQUEST, "请输入小组名称");
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            return ResponseEntity.status(HttpStatus.CREATED)
                .cacheControl(CacheControl.noStore())
                .body(groupService.createGroup(user.get().email(), body.name()));
        } catch (Exception exception) {
            return mapException("create-group", exception);
        }
    }

    @PostMapping("/{groupId}/requests")
    public ResponseEntity<?> requestJoin(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token,
        @PathVariable long groupId,
        HttpServletRequest request
    ) {
        if (!RequestOriginPolicy.isSameOrigin(request)) return error(HttpStatus.FORBIDDEN, "请求来源无效");
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            return ResponseEntity.status(HttpStatus.CREATED)
                .cacheControl(CacheControl.noStore())
                .body(groupService.requestJoin(user.get().email(), groupId));
        } catch (Exception exception) {
            return mapException("request-join", exception);
        }
    }

    @DeleteMapping("/requests/{requestId}")
    public ResponseEntity<?> cancelJoinRequest(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token,
        @PathVariable long requestId,
        HttpServletRequest request
    ) {
        if (!RequestOriginPolicy.isSameOrigin(request)) return error(HttpStatus.FORBIDDEN, "请求来源无效");
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            return ok(groupService.cancelJoinRequest(user.get().email(), requestId));
        } catch (Exception exception) {
            return mapException("cancel-join-request", exception);
        }
    }

    @PostMapping("/requests/{requestId}/review")
    public ResponseEntity<?> reviewJoinRequest(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token,
        @PathVariable long requestId,
        @RequestBody(required = false) ReviewRequest body,
        HttpServletRequest request
    ) {
        if (!RequestOriginPolicy.isSameOrigin(request)) return error(HttpStatus.FORBIDDEN, "请求来源无效");
        String action = body == null || body.action() == null ? "" : body.action().trim().toLowerCase();
        if (!"approve".equals(action) && !"reject".equals(action)) {
            return error(HttpStatus.BAD_REQUEST, "审批操作无效");
        }
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            return ok(groupService.reviewJoinRequest(user.get().email(), requestId, "approve".equals(action)));
        } catch (Exception exception) {
            return mapException("review-join-request", exception);
        }
    }

    @PostMapping("/leave")
    public ResponseEntity<?> leaveGroup(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token,
        HttpServletRequest request
    ) {
        if (!RequestOriginPolicy.isSameOrigin(request)) return error(HttpStatus.FORBIDDEN, "请求来源无效");
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            return ok(groupService.leaveGroup(user.get().email()));
        } catch (Exception exception) {
            return mapException("leave-group", exception);
        }
    }

    private ResponseEntity<?> mapException(String operation, Exception exception) {
        if (exception instanceof GroupValidationException) return error(HttpStatus.BAD_REQUEST, exception.getMessage());
        if (exception instanceof GroupConflictException) return error(HttpStatus.CONFLICT, exception.getMessage());
        if (exception instanceof GroupForbiddenException) return error(HttpStatus.FORBIDDEN, exception.getMessage());
        if (exception instanceof GroupNotFoundException) return error(HttpStatus.NOT_FOUND, exception.getMessage());
        if (exception instanceof GroupDisabledException) return error(HttpStatus.SERVICE_UNAVAILABLE, exception.getMessage());
        LOGGER.warn("Group operation {} failed", operation, exception);
        return error(HttpStatus.SERVICE_UNAVAILABLE, "小组服务暂时不可用");
    }

    private ResponseEntity<?> ok(Object body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    private ResponseEntity<Map<String, String>> error(HttpStatus status, String message) {
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).body(Map.of("message", message));
    }

    public record CreateGroupRequest(String name) {}
    public record ReviewRequest(String action) {}
}
