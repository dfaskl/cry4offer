package com.jobtracker.careerflow.backup;

import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;

@Component
public class BackupDocumentValidator {
    private static final int MAX_BACKUP_BYTES = 10 * 1024 * 1024;
    private static final int MAX_APPLICATIONS = 2_000;
    private static final int MAX_EVENTS = 5_000;

    private final ObjectMapper objectMapper;

    public BackupDocumentValidator(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public BackupSummary validate(String json) throws Exception {
        String safeJson = json == null ? "{}" : json;
        if (safeJson.getBytes(StandardCharsets.UTF_8).length > MAX_BACKUP_BYTES) {
            throw new InvalidBackupException("备份文件体积超过上限（10 MB）");
        }
        JsonNode root = objectMapper.readTree(safeJson);
        if (!root.isObject()) throw new InvalidBackupException("备份内容不是 JSON 对象");
        JsonNode applications = root.path("applications");
        JsonNode events = root.path("events");
        if (!applications.isArray() || !events.isArray()) {
            throw new InvalidBackupException("备份缺少 applications 或 events 数组");
        }
        if (applications.size() > MAX_APPLICATIONS) {
            throw new InvalidBackupException("投递记录数量超过上限（" + MAX_APPLICATIONS + "）");
        }
        if (events.size() > MAX_EVENTS) {
            throw new InvalidBackupException("日程记录数量超过上限（" + MAX_EVENTS + "）");
        }
        for (JsonNode item : applications) {
            if (!item.isObject()) throw new InvalidBackupException("applications 中存在非对象记录");
        }
        for (JsonNode item : events) {
            if (!item.isObject()) throw new InvalidBackupException("events 中存在非对象记录");
        }
        return new BackupSummary(applications.size(), events.size());
    }

    public record BackupSummary(int applicationCount, int eventCount) {}

    public static class InvalidBackupException extends RuntimeException {
        public InvalidBackupException(String message) { super(message); }
    }
}
