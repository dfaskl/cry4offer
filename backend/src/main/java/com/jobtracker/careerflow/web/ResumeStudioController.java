package com.jobtracker.careerflow.web;

import com.jobtracker.careerflow.database.ApplicationService.SandboxDisabledException;
import com.jobtracker.careerflow.database.LegacyReadService.LegacyUser;
import com.jobtracker.careerflow.database.ResumeStudioService;
import com.jobtracker.careerflow.database.ResumeStudioService.ImportResult;
import com.jobtracker.careerflow.database.ResumeStudioService.ResumeTemplateInput;
import com.jobtracker.careerflow.database.ResumeStudioService.ResumeTemplateView;
import com.jobtracker.careerflow.database.ResumeStudioService.ResumeVersionInput;
import com.jobtracker.careerflow.database.ResumeStudioService.ResumeVersionView;
import com.jobtracker.careerflow.database.ResumeStudioService.StudioNotFoundException;
import com.jobtracker.careerflow.database.ResumeStudioService.StudioValidationException;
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
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/poc/resume-studio")
public class ResumeStudioController {
    private static final Logger LOGGER = LoggerFactory.getLogger(ResumeStudioController.class);

    private final AuthController authController;
    private final ResumeStudioService studioService;

    public ResumeStudioController(AuthController authController, ResumeStudioService studioService) {
        this.authController = authController;
        this.studioService = studioService;
    }

    @GetMapping("/versions")
    public ResponseEntity<?> list(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token
    ) {
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new VersionsResponse(studioService.list(user.get().email())));
        } catch (Exception exception) {
            return mapException("list", exception);
        }
    }

    @PostMapping("/versions")
    public ResponseEntity<?> create(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token,
        @RequestBody(required = false) ResumeVersionInput body,
        HttpServletRequest request
    ) {
        if (!RequestOriginPolicy.isSameOrigin(request)) return error(HttpStatus.FORBIDDEN, "请求来源无效");
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            ResumeVersionView created = studioService.create(user.get().email(), body);
            return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore())
                .body(new VersionResponse(created));
        } catch (Exception exception) {
            return mapException("create", exception);
        }
    }

    @PutMapping("/versions/{id}")
    public ResponseEntity<?> update(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token,
        @PathVariable String id,
        @RequestBody(required = false) ResumeVersionInput body,
        HttpServletRequest request
    ) {
        if (!RequestOriginPolicy.isSameOrigin(request)) return error(HttpStatus.FORBIDDEN, "请求来源无效");
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            ResumeVersionView updated = studioService.update(user.get().email(), id, body);
            return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new VersionResponse(updated));
        } catch (Exception exception) {
            return mapException("update", exception);
        }
    }

    @PostMapping("/versions/{id}/duplicate")
    public ResponseEntity<?> duplicate(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token,
        @PathVariable String id,
        @RequestBody(required = false) DuplicateRequest body,
        HttpServletRequest request
    ) {
        if (!RequestOriginPolicy.isSameOrigin(request)) return error(HttpStatus.FORBIDDEN, "请求来源无效");
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            ResumeVersionView copy = studioService.duplicate(user.get().email(), id, body == null ? null : body.name());
            return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore())
                .body(new VersionResponse(copy));
        } catch (Exception exception) {
            return mapException("duplicate", exception);
        }
    }

    @DeleteMapping("/versions/{id}")
    public ResponseEntity<?> delete(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token,
        @PathVariable String id,
        HttpServletRequest request
    ) {
        if (!RequestOriginPolicy.isSameOrigin(request)) return error(HttpStatus.FORBIDDEN, "请求来源无效");
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            List<ResumeVersionView> items = studioService.delete(user.get().email(), id);
            return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new VersionsResponse(items));
        } catch (Exception exception) {
            return mapException("delete", exception);
        }
    }

    @GetMapping("/templates")
    public ResponseEntity<?> listTemplates(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token
    ) {
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new TemplatesResponse(studioService.listTemplates(user.get().email())));
        } catch (Exception exception) {
            return mapException("listTemplates", exception);
        }
    }

    @PostMapping("/templates/batch")
    public ResponseEntity<?> batchUpsertTemplates(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token,
        @RequestBody(required = false) TemplatesBatchRequest body,
        HttpServletRequest request
    ) {
        if (!RequestOriginPolicy.isSameOrigin(request)) return error(HttpStatus.FORBIDDEN, "请求来源无效");
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            List<ResumeTemplateView> items = studioService.batchUpsertTemplates(
                user.get().email(),
                body == null ? null : body.templates()
            );
            return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new TemplatesResponse(items));
        } catch (Exception exception) {
            return mapException("batchUpsertTemplates", exception);
        }
    }

    @DeleteMapping("/templates/{id}")
    public ResponseEntity<?> deleteTemplate(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token,
        @PathVariable String id,
        HttpServletRequest request
    ) {
        if (!RequestOriginPolicy.isSameOrigin(request)) return error(HttpStatus.FORBIDDEN, "请求来源无效");
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            List<ResumeTemplateView> items = studioService.deleteTemplate(user.get().email(), id);
            return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new TemplatesResponse(items));
        } catch (Exception exception) {
            return mapException("deleteTemplate", exception);
        }
    }

    @PostMapping("/import")
    public ResponseEntity<?> importVersions(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token,
        @RequestBody(required = false) ImportRequest body,
        HttpServletRequest request
    ) {
        if (!RequestOriginPolicy.isSameOrigin(request)) return error(HttpStatus.FORBIDDEN, "请求来源无效");
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            ImportResult result = studioService.importVersions(
                user.get().email(),
                body == null ? null : body.versions(),
                body != null && body.replaceExisting()
            );
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(result);
        } catch (Exception exception) {
            return mapException("import", exception);
        }
    }

    private ResponseEntity<?> mapException(String operation, Exception exception) {
        if (exception instanceof StudioValidationException) return error(HttpStatus.BAD_REQUEST, exception.getMessage());
        if (exception instanceof StudioNotFoundException) return error(HttpStatus.NOT_FOUND, exception.getMessage());
        if (exception instanceof SandboxDisabledException) return error(HttpStatus.SERVICE_UNAVAILABLE, exception.getMessage());
        LOGGER.warn("Resume studio {} failed", operation, exception);
        return error(HttpStatus.SERVICE_UNAVAILABLE, "简历工作台服务暂时不可用");
    }

    private ResponseEntity<Map<String, String>> error(HttpStatus status, String message) {
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).body(Map.of("message", message));
    }

    public record DuplicateRequest(String name) {}
    public record ImportRequest(List<ResumeVersionInput> versions, boolean replaceExisting) {}
    public record TemplatesBatchRequest(List<ResumeTemplateInput> templates) {}
    public record VersionResponse(ResumeVersionView item) {}
    public record VersionsResponse(List<ResumeVersionView> items) {}
    public record TemplatesResponse(List<ResumeTemplateView> items) {}
}
