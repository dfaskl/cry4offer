package com.jobtracker.careerflow.database;

import com.jobtracker.careerflow.config.AppEnvironment;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Properties;
import java.util.Set;
import java.util.UUID;

@Component
public class ResumeAttachmentService {
    public static final long MAX_FILE_BYTES = 15L * 1024 * 1024;
    public static final int MAX_VERSIONS_PER_USER = 30;
    public static final int MAX_DISPLAY_NAME_LENGTH = 80;
    private static final ZoneId SHANGHAI = ZoneId.of("Asia/Shanghai");
    private static final DateTimeFormatter TIME_FORMAT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");
    private static final DateTimeFormatter DATE_FORMAT = DateTimeFormatter.ofPattern("yyyy-MM-dd");
    private static final Set<String> ALLOWED_EXTENSIONS = Set.of(
        ".pdf", ".doc", ".docx", ".png", ".jpg", ".jpeg", ".webp", ".md", ".txt"
    );
    private static final Map<String, String> EXTENSION_MEDIA_TYPES = Map.of(
        ".pdf", "application/pdf",
        ".doc", "application/msword",
        ".docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ".png", "image/png",
        ".jpg", "image/jpeg",
        ".jpeg", "image/jpeg",
        ".webp", "image/webp",
        ".md", "text/markdown; charset=UTF-8",
        ".txt", "text/plain; charset=UTF-8"
    );

    private final Environment environment;
    private final ApplicationService applicationService;

    public ResumeAttachmentService(Environment environment, ApplicationService applicationService) {
        this.environment = environment;
        this.applicationService = applicationService;
    }

    public List<ResumeAttachmentView> list(String email) throws Exception {
        try (Connection connection = openConnection()) {
            long userId = requireUserId(connection, email);
            return listByUserId(connection, userId);
        }
    }

    public Optional<String> latestVersionId(String email) throws Exception {
        try (Connection connection = openConnection()) {
            long userId = requireUserId(connection, email);
            try (PreparedStatement statement = connection.prepareStatement(
                "SELECT id FROM resume_attachments WHERE user_id=? ORDER BY version_number DESC, created_at DESC LIMIT 1"
            )) {
                statement.setLong(1, userId);
                try (ResultSet rows = statement.executeQuery()) {
                    return rows.next() ? Optional.ofNullable(rows.getString(1)) : Optional.empty();
                }
            }
        }
    }

    public ResumeAttachmentView upload(String email, String originalFilename, String contentType, byte[] bytes) throws Exception {
        return upload(email, originalFilename, contentType, bytes, null);
    }

    public ResumeAttachmentView upload(
        String email,
        String originalFilename,
        String contentType,
        byte[] bytes,
        String requestedDisplayName
    ) throws Exception {
        if (bytes == null || bytes.length == 0) {
            throw new ResumeValidationException("请选择非空的简历附件文件");
        }
        if (bytes.length > MAX_FILE_BYTES) {
            throw new ResumeValidationException("简历附件大小不能超过 15 MB");
        }
        String cleanName = sanitizeOriginalFilename(originalFilename);
        String ext = extractExtension(cleanName);
        if (!ALLOWED_EXTENSIONS.contains(ext)) {
            throw new ResumeValidationException("仅支持 PDF、Word（doc/docx）、图片（png/jpg/webp）或文本（md/txt）格式的简历附件");
        }
        String resolvedContentType = EXTENSION_MEDIA_TYPES.getOrDefault(
            ext,
            contentType != null && !contentType.isBlank() ? contentType.trim() : "application/octet-stream"
        );

        String id = "res_" + System.currentTimeMillis() + "_" + UUID.randomUUID().toString().substring(0, 6);
        String storedFilename = id + ext;
        long now = System.currentTimeMillis();
        String displayName = (requestedDisplayName == null || requestedDisplayName.isBlank())
            ? formatDate(now)
            : sanitizeDisplayName(requestedDisplayName);

        Path targetFile = null;
        try (Connection connection = openConnection()) {
            connection.setAutoCommit(false);
            try {
                long userId = requireUserId(connection, email);
                int currentCount = countByUserId(connection, userId);
                if (currentCount >= MAX_VERSIONS_PER_USER) {
                    throw new ResumeValidationException("最多保存 " + MAX_VERSIONS_PER_USER + " 份简历附件，请先删除不需要的旧简历");
                }
                int nextVersion = maxVersionNumber(connection, userId) + 1;

                Path userDir = userStorageDir(userId);
                Files.createDirectories(userDir);
                targetFile = userDir.resolve(storedFilename).normalize();
                if (!targetFile.startsWith(userDir)) {
                    throw new ResumeValidationException("非法文件路径");
                }
                Files.write(targetFile, bytes);

                try (PreparedStatement insert = connection.prepareStatement(
                    "INSERT INTO resume_attachments(id,user_id,version_number,display_name,original_filename,stored_filename,content_type,file_size,created_at) "
                        + "VALUES(?,?,?,?,?,?,?,?,?)"
                )) {
                    insert.setString(1, id);
                    insert.setLong(2, userId);
                    insert.setInt(3, nextVersion);
                    insert.setString(4, displayName);
                    insert.setString(5, cleanName);
                    insert.setString(6, storedFilename);
                    insert.setString(7, resolvedContentType);
                    insert.setLong(8, bytes.length);
                    insert.setLong(9, now);
                    insert.executeUpdate();
                }
                connection.commit();
                return new ResumeAttachmentView(
                    id, nextVersion, displayName, displayName, cleanName, resolvedContentType, bytes.length, formatMillis(now)
                );
            } catch (Exception exception) {
                connection.rollback();
                if (targetFile != null) {
                    try { Files.deleteIfExists(targetFile); } catch (IOException ignored) {}
                }
                throw exception;
            }
        }
    }

    public List<ResumeAttachmentView> rename(String email, String id, String requestedDisplayName) throws Exception {
        String cleanId = id == null ? "" : id.trim();
        if (cleanId.isEmpty()) throw new ResumeNotFoundException("简历附件不存在");
        String displayName = sanitizeDisplayName(requestedDisplayName);

        try (Connection connection = openConnection()) {
            connection.setAutoCommit(false);
            try {
                long userId = requireUserId(connection, email);
                try (PreparedStatement update = connection.prepareStatement(
                    "UPDATE resume_attachments SET display_name=? WHERE id=? AND user_id=?"
                )) {
                    update.setString(1, displayName);
                    update.setString(2, cleanId);
                    update.setLong(3, userId);
                    if (update.executeUpdate() == 0) {
                        throw new ResumeNotFoundException("简历附件不存在");
                    }
                }
                connection.commit();
                return listByUserId(connection, userId);
            } catch (Exception exception) {
                connection.rollback();
                throw exception;
            }
        }
    }

    public List<ResumeAttachmentView> reorder(String email, List<String> orderedIds) throws Exception {
        if (orderedIds == null || orderedIds.isEmpty()) {
            throw new ResumeValidationException("排序列表不能为空");
        }
        List<String> cleaned = orderedIds.stream()
            .map(id -> id == null ? "" : id.trim())
            .filter(id -> !id.isEmpty())
            .toList();
        if (cleaned.size() != orderedIds.size() || new HashSet<>(cleaned).size() != cleaned.size()) {
            throw new ResumeValidationException("排序列表包含无效或重复的简历版本");
        }

        try (Connection connection = openConnection()) {
            connection.setAutoCommit(false);
            try {
                long userId = requireUserId(connection, email);
                List<ResumeAttachmentView> existing = listByUserId(connection, userId);
                if (existing.size() != cleaned.size()) {
                    throw new ResumeValidationException("排序列表与当前简历版本数量不一致，请刷新后重试");
                }
                Set<String> existingIds = new HashSet<>();
                for (ResumeAttachmentView item : existing) existingIds.add(item.id());
                if (!existingIds.containsAll(cleaned)) {
                    throw new ResumeValidationException("排序列表包含不存在的简历版本");
                }

                try (PreparedStatement update = connection.prepareStatement(
                    "UPDATE resume_attachments SET version_number=? WHERE id=? AND user_id=?"
                )) {
                    for (int i = 0; i < cleaned.size(); i++) {
                        update.setInt(1, i + 1);
                        update.setString(2, cleaned.get(i));
                        update.setLong(3, userId);
                        update.addBatch();
                    }
                    update.executeBatch();
                }
                connection.commit();
                return listByUserId(connection, userId);
            } catch (Exception exception) {
                connection.rollback();
                throw exception;
            }
        }
    }

    public List<ResumeAttachmentView> delete(String email, String id) throws Exception {
        String cleanId = id == null ? "" : id.trim();
        if (cleanId.isEmpty()) throw new ResumeNotFoundException("简历版本不存在");

        Path fileToDelete = null;
        try (Connection connection = openConnection()) {
            connection.setAutoCommit(false);
            try {
                long userId = requireUserId(connection, email);
                String storedFilename = null;
                try (PreparedStatement query = connection.prepareStatement(
                    "SELECT stored_filename FROM resume_attachments WHERE id=? AND user_id=?"
                )) {
                    query.setString(1, cleanId);
                    query.setLong(2, userId);
                    try (ResultSet rows = query.executeQuery()) {
                        if (!rows.next()) throw new ResumeNotFoundException("简历版本不存在");
                        storedFilename = rows.getString(1);
                    }
                }

                try (PreparedStatement delete = connection.prepareStatement(
                    "DELETE FROM resume_attachments WHERE id=? AND user_id=?"
                )) {
                    delete.setString(1, cleanId);
                    delete.setLong(2, userId);
                    delete.executeUpdate();
                }

                List<ResumeAttachmentView> remaining = listByUserId(connection, userId);
                try (PreparedStatement renumber = connection.prepareStatement(
                    "UPDATE resume_attachments SET version_number=? WHERE id=? AND user_id=?"
                )) {
                    for (int i = 0; i < remaining.size(); i++) {
                        int targetVersion = i + 1;
                        if (remaining.get(i).versionNumber() != targetVersion) {
                            renumber.setInt(1, targetVersion);
                            renumber.setString(2, remaining.get(i).id());
                            renumber.setLong(3, userId);
                            renumber.addBatch();
                        }
                    }
                    renumber.executeBatch();
                }

                connection.commit();
                if (storedFilename != null && !storedFilename.isBlank()) {
                    Path userDir = userStorageDir(userId);
                    Path candidate = userDir.resolve(storedFilename).normalize();
                    if (candidate.startsWith(userDir)) {
                        fileToDelete = candidate;
                    }
                }
                List<ResumeAttachmentView> updated = listByUserId(connection, userId);
                if (fileToDelete != null) {
                    try { Files.deleteIfExists(fileToDelete); } catch (IOException ignored) {}
                }
                return updated;
            } catch (Exception exception) {
                connection.rollback();
                throw exception;
            }
        }
    }

    public ResumeAttachmentFile loadFile(String email, String id) throws Exception {
        String cleanId = id == null ? "" : id.trim();
        if (cleanId.isEmpty()) throw new ResumeNotFoundException("简历版本不存在");
        try (Connection connection = openConnection()) {
            long userId = requireUserId(connection, email);
            try (PreparedStatement statement = connection.prepareStatement(
                "SELECT id,version_number,display_name,original_filename,stored_filename,content_type,file_size,created_at "
                    + "FROM resume_attachments WHERE id=? AND user_id=?"
            )) {
                statement.setString(1, cleanId);
                statement.setLong(2, userId);
                try (ResultSet rows = statement.executeQuery()) {
                    if (!rows.next()) throw new ResumeNotFoundException("简历附件不存在");
                    int version = rows.getInt("version_number");
                    long createdAt = rows.getLong("created_at");
                    String displayName = resolveDisplayName(rows.getString("display_name"), createdAt);
                    String original = rows.getString("original_filename");
                    String stored = rows.getString("stored_filename");
                    String contentType = rows.getString("content_type");
                    long size = rows.getLong("file_size");
                    Path userDir = userStorageDir(userId);
                    Path path = userDir.resolve(stored).normalize();
                    if (!path.startsWith(userDir) || !Files.isRegularFile(path)) {
                        throw new ResumeNotFoundException("简历附件文件不存在或已被移除");
                    }
                    ResumeAttachmentView meta = new ResumeAttachmentView(
                        rows.getString("id"), version, displayName, displayName, original, contentType, size, formatMillis(createdAt)
                    );
                    return new ResumeAttachmentFile(meta, path);
                }
            }
        }
    }

    private List<ResumeAttachmentView> listByUserId(Connection connection, long userId) throws Exception {
        List<ResumeAttachmentView> result = new ArrayList<>();
        try (PreparedStatement statement = connection.prepareStatement(
            "SELECT id,version_number,display_name,original_filename,content_type,file_size,created_at "
                + "FROM resume_attachments WHERE user_id=? ORDER BY version_number ASC, created_at ASC"
        )) {
            statement.setLong(1, userId);
            try (ResultSet rows = statement.executeQuery()) {
                while (rows.next()) {
                    int version = rows.getInt("version_number");
                    long createdAt = rows.getLong("created_at");
                    String displayName = resolveDisplayName(rows.getString("display_name"), createdAt);
                    result.add(new ResumeAttachmentView(
                        rows.getString("id"),
                        version,
                        displayName,
                        displayName,
                        rows.getString("original_filename"),
                        rows.getString("content_type"),
                        rows.getLong("file_size"),
                        formatMillis(createdAt)
                    ));
                }
            }
        }
        return result;
    }

    private int countByUserId(Connection connection, long userId) throws Exception {
        try (PreparedStatement statement = connection.prepareStatement(
            "SELECT COUNT(*) FROM resume_attachments WHERE user_id=?"
        )) {
            statement.setLong(1, userId);
            try (ResultSet rows = statement.executeQuery()) {
                return rows.next() ? rows.getInt(1) : 0;
            }
        }
    }

    private int maxVersionNumber(Connection connection, long userId) throws Exception {
        try (PreparedStatement statement = connection.prepareStatement(
            "SELECT COALESCE(MAX(version_number), 0) FROM resume_attachments WHERE user_id=?"
        )) {
            statement.setLong(1, userId);
            try (ResultSet rows = statement.executeQuery()) {
                return rows.next() ? rows.getInt(1) : 0;
            }
        }
    }

    private long requireUserId(Connection connection, String email) throws Exception {
        String normalized = email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
        try (PreparedStatement statement = connection.prepareStatement(
            "SELECT id FROM users WHERE lower(email)=? AND disabled_at IS NULL"
        )) {
            statement.setString(1, normalized);
            try (ResultSet rows = statement.executeQuery()) {
                if (!rows.next()) throw new ResumeNotFoundException("当前账号不存在或已被停用");
                return rows.getLong(1);
            }
        }
    }

    Path resolveBaseStorageDir() {
        String configured = AppEnvironment.resumeAttachmentsDir(environment);
        if (configured != null && !configured.isBlank()) {
            return Path.of(configured).toAbsolutePath().normalize();
        }
        String databaseUrl = AppEnvironment.databaseUrl(environment);
        if (databaseUrl != null) {
            String pathPart = null;
            if (databaseUrl.startsWith("jdbc:sqlite:")) {
                pathPart = databaseUrl.substring("jdbc:sqlite:".length());
            } else if (databaseUrl.startsWith("sqlite:")) {
                pathPart = databaseUrl.substring("sqlite:".length());
            }
            if (pathPart != null) {
                int query = pathPart.indexOf('?');
                if (query >= 0) pathPart = pathPart.substring(0, query);
                pathPart = pathPart.trim();
                if (!pathPart.isEmpty() && !":memory:".equalsIgnoreCase(pathPart)) {
                    Path dbPath = Path.of(pathPart).toAbsolutePath().normalize();
                    Path parent = dbPath.getParent();
                    if (parent != null) {
                        return parent.resolve("resumes").normalize();
                    }
                }
            }
        }
        return Path.of("data", "resumes").toAbsolutePath().normalize();
    }

    private Path userStorageDir(long userId) {
        return resolveBaseStorageDir().resolve("user_" + userId).normalize();
    }

    private String sanitizeOriginalFilename(String filename) {
        String raw = filename == null ? "" : filename.trim();
        raw = raw.replace('\\', '/');
        int slash = raw.lastIndexOf('/');
        if (slash >= 0) raw = raw.substring(slash + 1);
        raw = raw.replaceAll("[\\r\\n\\t\\p{Cntrl}]", "").trim();
        if (raw.isEmpty()) throw new ResumeValidationException("文件名不能为空");
        if (raw.length() > 180) {
            String ext = extractExtension(raw);
            raw = raw.substring(0, 180 - ext.length()) + ext;
        }
        return raw;
    }

    private String extractExtension(String filename) {
        int dot = filename.lastIndexOf('.');
        if (dot <= 0 || dot == filename.length() - 1) return "";
        return filename.substring(dot).toLowerCase(Locale.ROOT);
    }

    private String sanitizeDisplayName(String value) {
        String clean = value == null ? "" : value.replaceAll("[\\r\\n\\t\\p{Cntrl}]", "").trim();
        if (clean.isEmpty()) throw new ResumeValidationException("简历名称不能为空");
        if (clean.length() > MAX_DISPLAY_NAME_LENGTH) {
            throw new ResumeValidationException("简历名称不能超过 " + MAX_DISPLAY_NAME_LENGTH + " 个字符");
        }
        return clean;
    }

    private String resolveDisplayName(String storedDisplayName, long createdAt) {
        if (storedDisplayName != null && !storedDisplayName.isBlank()) {
            return storedDisplayName.trim();
        }
        return formatDate(createdAt);
    }

    private String formatMillis(long millis) {
        if (millis <= 0) return "";
        return TIME_FORMAT.format(Instant.ofEpochMilli(millis).atZone(SHANGHAI));
    }

    private String formatDate(long millis) {
        long effective = millis > 0 ? millis : System.currentTimeMillis();
        return DATE_FORMAT.format(Instant.ofEpochMilli(effective).atZone(SHANGHAI));
    }

    private Connection openConnection() throws Exception {
        ApplicationService.SandboxStatus status = applicationService.status();
        if (!status.enabled()) throw new ApplicationService.SandboxDisabledException(status.message());
        LegacyDatabaseUrl config = LegacyDatabaseUrl.parse(AppEnvironment.databaseUrl(environment));
        Properties properties = new Properties();
        if (config.username() != null) properties.setProperty("user", config.username());
        if (config.password() != null) properties.setProperty("password", config.password());
        properties.setProperty("ApplicationName", "job-tracker-resumes");
        return PooledConnections.open(config, properties);
    }

    public record ResumeAttachmentView(
        String id,
        int versionNumber,
        String displayName,
        String versionLabel,
        String originalFilename,
        String contentType,
        long fileSize,
        String createdAt
    ) {}

    public record ResumeAttachmentFile(ResumeAttachmentView meta, Path filePath) {}

    public static class ResumeValidationException extends RuntimeException {
        public ResumeValidationException(String message) { super(message); }
    }

    public static class ResumeNotFoundException extends RuntimeException {
        public ResumeNotFoundException(String message) { super(message); }
    }
}
