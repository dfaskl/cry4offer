package com.jobtracker.careerflow.web;

import com.jobtracker.careerflow.database.ApplicationService.SandboxDisabledException;
import com.jobtracker.careerflow.database.LegacyReadService.LegacyUser;
import com.jobtracker.careerflow.database.ResumeAttachmentService;
import com.jobtracker.careerflow.database.ResumeAttachmentService.ResumeAttachmentFile;
import com.jobtracker.careerflow.database.ResumeAttachmentService.ResumeAttachmentView;
import com.jobtracker.careerflow.database.ResumeAttachmentService.ResumeNotFoundException;
import com.jobtracker.careerflow.database.ResumeAttachmentService.ResumeValidationException;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/poc/resumes")
public class ResumeAttachmentController {
    private static final Logger LOGGER = LoggerFactory.getLogger(ResumeAttachmentController.class);

    private final AuthController authController;
    private final ResumeAttachmentService resumeService;

    public ResumeAttachmentController(AuthController authController, ResumeAttachmentService resumeService) {
        this.authController = authController;
        this.resumeService = resumeService;
    }

    @GetMapping
    public ResponseEntity<?> list(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token
    ) {
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            List<ResumeAttachmentView> items = resumeService.list(user.get().email());
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new ResumeListResponse(items));
        } catch (Exception exception) {
            return mapException("list", exception);
        }
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> upload(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token,
        @RequestParam("file") MultipartFile file,
        @RequestParam(value = "displayName", required = false) String displayName,
        HttpServletRequest request
    ) {
        if (!RequestOriginPolicy.isSameOrigin(request)) return error(HttpStatus.FORBIDDEN, "请求来源无效");
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            if (file == null || file.isEmpty()) return error(HttpStatus.BAD_REQUEST, "请选择要上传的简历文件");
            ResumeAttachmentView created = resumeService.upload(
                user.get().email(),
                file.getOriginalFilename(),
                file.getContentType(),
                file.getBytes(),
                displayName
            );
            List<ResumeAttachmentView> items = resumeService.list(user.get().email());
            return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore())
                .body(new ResumeUploadResponse(created, items));
        } catch (Exception exception) {
            return mapException("upload", exception);
        }
    }

    @PatchMapping("/{id}")
    public ResponseEntity<?> rename(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token,
        @PathVariable String id,
        @RequestBody(required = false) RenameRequest body,
        HttpServletRequest request
    ) {
        if (!RequestOriginPolicy.isSameOrigin(request)) return error(HttpStatus.FORBIDDEN, "请求来源无效");
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            List<ResumeAttachmentView> items = resumeService.rename(
                user.get().email(),
                id,
                body == null ? null : body.displayName()
            );
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new ResumeListResponse(items));
        } catch (Exception exception) {
            return mapException("rename", exception);
        }
    }

    @PutMapping("/reorder")
    public ResponseEntity<?> reorder(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token,
        @RequestBody(required = false) ReorderRequest body,
        HttpServletRequest request
    ) {
        if (!RequestOriginPolicy.isSameOrigin(request)) return error(HttpStatus.FORBIDDEN, "请求来源无效");
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            List<ResumeAttachmentView> items = resumeService.reorder(
                user.get().email(),
                body == null ? null : body.orderedIds()
            );
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new ResumeListResponse(items));
        } catch (Exception exception) {
            return mapException("reorder", exception);
        }
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> delete(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token,
        @PathVariable String id,
        HttpServletRequest request
    ) {
        if (!RequestOriginPolicy.isSameOrigin(request)) return error(HttpStatus.FORBIDDEN, "请求来源无效");
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            List<ResumeAttachmentView> items = resumeService.delete(user.get().email(), id);
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new ResumeListResponse(items));
        } catch (Exception exception) {
            return mapException("delete", exception);
        }
    }

    @GetMapping("/{id}/file")
    public ResponseEntity<?> downloadOrPreview(
        @CookieValue(value = AuthController.COOKIE_NAME, required = false) String token,
        @PathVariable String id,
        @RequestParam(value = "download", defaultValue = "false") boolean download
    ) {
        try {
            Optional<LegacyUser> user = authController.authenticatedUser(token);
            if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "请先登录");
            ResumeAttachmentFile loaded = resumeService.loadFile(user.get().email(), id);
            ResumeAttachmentView meta = loaded.meta();
            long length = Files.size(loaded.filePath());
            Resource resource = new FileSystemResource(loaded.filePath());
            MediaType mediaType;
            try {
                mediaType = MediaType.parseMediaType(meta.contentType());
            } catch (Exception ignored) {
                mediaType = MediaType.APPLICATION_OCTET_STREAM;
            }
            String safeTitle = meta.displayName().replaceAll("[\\\\/:*?\"<>|]", "_").trim();
            String downloadName = (safeTitle.isEmpty() ? "简历" : safeTitle) + "_" + meta.originalFilename();
            ContentDisposition disposition = (download
                ? ContentDisposition.attachment()
                : ContentDisposition.inline())
                .filename(downloadName, StandardCharsets.UTF_8)
                .build();
            HttpHeaders headers = new HttpHeaders();
            headers.setContentDisposition(disposition);
            headers.setContentLength(length);
            return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .headers(headers)
                .contentType(mediaType)
                .body(resource);
        } catch (Exception exception) {
            return mapException("file", exception);
        }
    }

    private ResponseEntity<?> mapException(String operation, Exception exception) {
        if (exception instanceof ResumeValidationException) return error(HttpStatus.BAD_REQUEST, exception.getMessage());
        if (exception instanceof ResumeNotFoundException) return error(HttpStatus.NOT_FOUND, exception.getMessage());
        if (exception instanceof SandboxDisabledException) return error(HttpStatus.SERVICE_UNAVAILABLE, exception.getMessage());
        LOGGER.warn("Resume attachment {} failed", operation, exception);
        return error(HttpStatus.SERVICE_UNAVAILABLE, "简历附件服务暂时不可用");
    }

    private ResponseEntity<Map<String, String>> error(HttpStatus status, String message) {
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).body(Map.of("message", message));
    }

    public record RenameRequest(String displayName) {}
    public record ReorderRequest(List<String> orderedIds) {}
    public record ResumeListResponse(List<ResumeAttachmentView> items) {}
    public record ResumeUploadResponse(ResumeAttachmentView item, List<ResumeAttachmentView> items) {}
}
