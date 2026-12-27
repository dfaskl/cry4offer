package com.jobtracker.careerflow.database;

import com.jobtracker.careerflow.config.AppEnvironment;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Properties;
import java.util.UUID;

@Component
public class ResumeStudioService {
    public static final int MAX_VERSIONS_PER_USER = 100;
    public static final int MAX_TEMPLATES_PER_USER = 40;
    public static final int MAX_HTML_LENGTH = 500_000;
    public static final int MAX_JD_LENGTH = 40_000;
    public static final int MAX_NOTES_LENGTH = 8_000;
    private static final ZoneId SHANGHAI = ZoneId.of("Asia/Shanghai");
    private static final DateTimeFormatter TIME_FORMAT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

    private final Environment environment;
    private final ApplicationService applicationService;

    public ResumeStudioService(Environment environment, ApplicationService applicationService) {
        this.environment = environment;
        this.applicationService = applicationService;
    }

    public List<ResumeVersionView> list(String email) throws Exception {
        try (Connection connection = openConnection()) {
            long userId = requireUserId(connection, email);
            return listByUserId(connection, userId);
        }
    }

    public ResumeVersionView get(String email, String id) throws Exception {
        String cleanId = cleanId(id);
        try (Connection connection = openConnection()) {
            long userId = requireUserId(connection, email);
            return findOne(connection, userId, cleanId);
        }
    }

    public ResumeVersionView create(String email, ResumeVersionInput input) throws Exception {
        ResumeVersionInput clean = validateInput(input);
        long now = System.currentTimeMillis();
        String id = "rsv_" + now + "_" + UUID.randomUUID().toString().substring(0, 6);
        try (Connection connection = openConnection()) {
            connection.setAutoCommit(false);
            try {
                long userId = requireUserId(connection, email);
                if (countByUserId(connection, userId) >= MAX_VERSIONS_PER_USER) {
                    throw new StudioValidationException("最多保存 " + MAX_VERSIONS_PER_USER + " 份 JD 定制简历版本，请先清理不需要的旧版本");
                }
                insertRow(connection, userId, id, clean, now, now);
                connection.commit();
                return toView(id, clean, now, now);
            } catch (Exception exception) {
                connection.rollback();
                throw exception;
            }
        }
    }

    public ResumeVersionView update(String email, String id, ResumeVersionInput input) throws Exception {
        String cleanId = cleanId(id);
        ResumeVersionInput clean = validateInput(input);
        long now = System.currentTimeMillis();
        try (Connection connection = openConnection()) {
            connection.setAutoCommit(false);
            try {
                long userId = requireUserId(connection, email);
                ResumeVersionView existing = findOne(connection, userId, cleanId);
                try (PreparedStatement statement = connection.prepareStatement(
                    "UPDATE resume_studio_versions SET name=?,base_template_id=?,company=?,position=?,jd_text=?,"
                        + "sheet_html=?,notes=?,linked_application_id=?,updated_at=? WHERE id=? AND user_id=?"
                )) {
                    statement.setString(1, clean.name());
                    statement.setString(2, clean.baseTemplateId());
                    statement.setString(3, clean.company());
                    statement.setString(4, clean.position());
                    statement.setString(5, clean.jdText());
                    statement.setString(6, clean.sheetHtml());
                    statement.setString(7, clean.notes());
                    statement.setString(8, clean.linkedApplicationId());
                    statement.setLong(9, now);
                    statement.setString(10, cleanId);
                    statement.setLong(11, userId);
                    if (statement.executeUpdate() == 0) {
                        throw new StudioNotFoundException("简历版本不存在");
                    }
                }
                connection.commit();
                return new ResumeVersionView(
                    existing.id(), clean.name(), clean.baseTemplateId(), clean.company(), clean.position(),
                    clean.jdText(), clean.sheetHtml(), clean.notes(), clean.linkedApplicationId(),
                    existing.createdAt(), formatMillis(now), existing.createdAtMillis(), now
                );
            } catch (Exception exception) {
                connection.rollback();
                throw exception;
            }
        }
    }

    public ResumeVersionView duplicate(String email, String id, String requestedName) throws Exception {
        String cleanId = cleanId(id);
        long now = System.currentTimeMillis();
        String copyId = "rsv_" + now + "_" + UUID.randomUUID().toString().substring(0, 6);
        try (Connection connection = openConnection()) {
            connection.setAutoCommit(false);
            try {
                long userId = requireUserId(connection, email);
                if (countByUserId(connection, userId) >= MAX_VERSIONS_PER_USER) {
                    throw new StudioValidationException("最多保存 " + MAX_VERSIONS_PER_USER + " 份 JD 定制简历版本");
                }
                ResumeVersionView source = findOne(connection, userId, cleanId);
                String name = (requestedName != null && !requestedName.isBlank())
                    ? trimMax(requestedName, 120, "版本名称")
                    : trimMax(source.name() + "-副本", 120, "版本名称");
                ResumeVersionInput copy = new ResumeVersionInput(
                    name, source.baseTemplateId(), source.company(), source.position(),
                    source.jdText(), source.sheetHtml(), source.notes(), ""
                );
                insertRow(connection, userId, copyId, copy, now, now);
                connection.commit();
                return toView(copyId, copy, now, now);
            } catch (Exception exception) {
                connection.rollback();
                throw exception;
            }
        }
    }

    public List<ResumeVersionView> delete(String email, String id) throws Exception {
        String cleanId = cleanId(id);
        try (Connection connection = openConnection()) {
            connection.setAutoCommit(false);
            try {
                long userId = requireUserId(connection, email);
                try (PreparedStatement statement = connection.prepareStatement(
                    "DELETE FROM resume_studio_versions WHERE id=? AND user_id=?"
                )) {
                    statement.setString(1, cleanId);
                    statement.setLong(2, userId);
                    if (statement.executeUpdate() == 0) {
                        throw new StudioNotFoundException("简历版本不存在");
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

    public List<ResumeTemplateView> listTemplates(String email) throws Exception {
        try (Connection connection = openConnection()) {
            long userId = requireUserId(connection, email);
            return listTemplatesByUserId(connection, userId);
        }
    }

    public List<ResumeTemplateView> batchUpsertTemplates(String email, List<ResumeTemplateInput> incoming) throws Exception {
        if (incoming == null || incoming.isEmpty()) {
            throw new StudioValidationException("请至少选择一个母版 HTML 文件");
        }
        if (incoming.size() > 20) {
            throw new StudioValidationException("单次最多导入 20 套母版");
        }
        List<ResumeTemplateInput> cleaned = new ArrayList<>();
        for (ResumeTemplateInput item : incoming) {
            cleaned.add(validateTemplateInput(item));
        }

        try (Connection connection = openConnection()) {
            connection.setAutoCommit(false);
            try {
                long userId = requireUserId(connection, email);
                long baseNow = System.currentTimeMillis();
                for (int i = 0; i < cleaned.size(); i++) {
                    ResumeTemplateInput item = cleaned.get(i);
                    long ts = baseNow + i;
                    String targetId = (item.id() == null || item.id().isBlank())
                        ? "tpl:custom_" + ts + "_" + UUID.randomUUID().toString().substring(0, 6)
                        : item.id().trim();
                    boolean exists = templateExists(connection, userId, targetId);
                    if (!exists && countTemplatesByUserId(connection, userId) >= MAX_TEMPLATES_PER_USER) {
                        throw new StudioValidationException("最多保存 " + MAX_TEMPLATES_PER_USER + " 套母版，请先删除不需要的自定义母版");
                    }
                    upsertTemplateRow(connection, userId, targetId, item, exists, ts);
                }
                connection.commit();
                return listTemplatesByUserId(connection, userId);
            } catch (Exception exception) {
                connection.rollback();
                throw exception;
            }
        }
    }

    public List<ResumeTemplateView> deleteTemplate(String email, String id) throws Exception {
        String cleanId = cleanId(id);
        try (Connection connection = openConnection()) {
            connection.setAutoCommit(false);
            try {
                long userId = requireUserId(connection, email);
                try (PreparedStatement statement = connection.prepareStatement(
                    "DELETE FROM resume_studio_templates WHERE id=? AND user_id=?"
                )) {
                    statement.setString(1, cleanId);
                    statement.setLong(2, userId);
                    statement.executeUpdate();
                }
                connection.commit();
                return listTemplatesByUserId(connection, userId);
            } catch (Exception exception) {
                connection.rollback();
                throw exception;
            }
        }
    }

    private void upsertTemplateRow(
        Connection connection,
        long userId,
        String id,
        ResumeTemplateInput input,
        boolean exists,
        long now
    ) throws Exception {
        if (exists) {
            try (PreparedStatement statement = connection.prepareStatement(
                "UPDATE resume_studio_templates SET name=?,category=?,default_title=?,sheet_html=?,is_override=?,updated_at=? "
                    + "WHERE id=? AND user_id=?"
            )) {
                statement.setString(1, input.name());
                statement.setString(2, input.category());
                statement.setString(3, input.defaultTitle());
                statement.setString(4, input.sheetHtml());
                statement.setBoolean(5, input.isOverride());
                statement.setLong(6, now);
                statement.setString(7, id);
                statement.setLong(8, userId);
                statement.executeUpdate();
            }
        } else {
            try (PreparedStatement statement = connection.prepareStatement(
                "INSERT INTO resume_studio_templates(id,user_id,name,category,default_title,sheet_html,is_override,created_at,updated_at) "
                    + "VALUES(?,?,?,?,?,?,?,?,?)"
            )) {
                statement.setString(1, id);
                statement.setLong(2, userId);
                statement.setString(3, input.name());
                statement.setString(4, input.category());
                statement.setString(5, input.defaultTitle());
                statement.setString(6, input.sheetHtml());
                statement.setBoolean(7, input.isOverride());
                statement.setLong(8, now);
                statement.setLong(9, now);
                statement.executeUpdate();
            }
        }
    }

    private boolean templateExists(Connection connection, long userId, String id) throws Exception {
        try (PreparedStatement statement = connection.prepareStatement(
            "SELECT 1 FROM resume_studio_templates WHERE user_id=? AND id=?"
        )) {
            statement.setLong(1, userId);
            statement.setString(2, id);
            try (ResultSet rows = statement.executeQuery()) {
                return rows.next();
            }
        }
    }

    private int countTemplatesByUserId(Connection connection, long userId) throws Exception {
        try (PreparedStatement statement = connection.prepareStatement(
            "SELECT COUNT(*) FROM resume_studio_templates WHERE user_id=?"
        )) {
            statement.setLong(1, userId);
            try (ResultSet rows = statement.executeQuery()) {
                return rows.next() ? rows.getInt(1) : 0;
            }
        }
    }

    private List<ResumeTemplateView> listTemplatesByUserId(Connection connection, long userId) throws Exception {
        List<ResumeTemplateView> result = new ArrayList<>();
        try (PreparedStatement statement = connection.prepareStatement(
            "SELECT id,name,category,default_title,sheet_html,is_override,created_at,updated_at "
                + "FROM resume_studio_templates WHERE user_id=? ORDER BY updated_at DESC, created_at DESC"
        )) {
            statement.setLong(1, userId);
            try (ResultSet rows = statement.executeQuery()) {
                while (rows.next()) {
                    long created = rows.getLong("created_at");
                    long updated = rows.getLong("updated_at");
                    result.add(new ResumeTemplateView(
                        rows.getString("id"),
                        rows.getString("name"),
                        rows.getString("category"),
                        rows.getString("default_title"),
                        rows.getString("sheet_html"),
                        rows.getBoolean("is_override"),
                        formatMillis(created),
                        formatMillis(updated),
                        created,
                        updated
                    ));
                }
            }
        }
        return result;
    }

    private ResumeTemplateInput validateTemplateInput(ResumeTemplateInput input) {
        if (input == null) throw new StudioValidationException("母版内容不能为空");
        String id = trimMax(input.id(), 80, "母版标识");
        String name = requiredMax(input.name(), 120, "母版名称");
        String category = trimMax(input.category(), 40, "母版分类");
        if (category.isEmpty()) category = "自定义母版";
        String defaultTitle = trimMax(input.defaultTitle(), 140, "默认导出文件名");
        if (defaultTitle.isEmpty()) defaultTitle = name;
        String sheetHtml = input.sheetHtml() == null ? "" : input.sheetHtml().trim();
        if (sheetHtml.isEmpty()) throw new StudioValidationException("母版 HTML 内容不能为空");
        if (sheetHtml.length() > MAX_HTML_LENGTH) {
            throw new StudioValidationException("母版 HTML 内容过大");
        }
        return new ResumeTemplateInput(id, name, category, defaultTitle, sheetHtml, input.isOverride());
    }

    public ImportResult importVersions(String email, List<ResumeVersionInput> incoming, boolean replaceExisting) throws Exception {
        if (incoming == null || incoming.isEmpty()) {
            throw new StudioValidationException("导入文件中没有可恢复的简历版本");
        }
        if (incoming.size() > MAX_VERSIONS_PER_USER) {
            throw new StudioValidationException("单次最多导入 " + MAX_VERSIONS_PER_USER + " 份简历版本");
        }
        List<ResumeVersionInput> cleaned = new ArrayList<>();
        for (ResumeVersionInput item : incoming) {
            cleaned.add(validateInput(item));
        }

        try (Connection connection = openConnection()) {
            connection.setAutoCommit(false);
            try {
                long userId = requireUserId(connection, email);
                if (replaceExisting) {
                    try (PreparedStatement clear = connection.prepareStatement(
                        "DELETE FROM resume_studio_versions WHERE user_id=?"
                    )) {
                        clear.setLong(1, userId);
                        clear.executeUpdate();
                    }
                } else {
                    int existing = countByUserId(connection, userId);
                    if (existing + cleaned.size() > MAX_VERSIONS_PER_USER) {
                        throw new StudioValidationException("导入后将超过最大数量限制（" + MAX_VERSIONS_PER_USER + " 份），请先删除旧版本或选择覆盖导入");
                    }
                }
                long baseNow = System.currentTimeMillis();
                for (int i = 0; i < cleaned.size(); i++) {
                    long ts = baseNow + i;
                    String id = "rsv_" + ts + "_" + UUID.randomUUID().toString().substring(0, 6);
                    insertRow(connection, userId, id, cleaned.get(i), ts, ts);
                }
                connection.commit();
                return new ImportResult(cleaned.size(), listByUserId(connection, userId));
            } catch (Exception exception) {
                connection.rollback();
                throw exception;
            }
        }
    }

    private void insertRow(
        Connection connection,
        long userId,
        String id,
        ResumeVersionInput input,
        long createdAt,
        long updatedAt
    ) throws Exception {
        try (PreparedStatement statement = connection.prepareStatement(
            "INSERT INTO resume_studio_versions(id,user_id,name,base_template_id,company,position,jd_text,"
                + "sheet_html,notes,linked_application_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)"
        )) {
            statement.setString(1, id);
            statement.setLong(2, userId);
            statement.setString(3, input.name());
            statement.setString(4, input.baseTemplateId());
            statement.setString(5, input.company());
            statement.setString(6, input.position());
            statement.setString(7, input.jdText());
            statement.setString(8, input.sheetHtml());
            statement.setString(9, input.notes());
            statement.setString(10, input.linkedApplicationId());
            statement.setLong(11, createdAt);
            statement.setLong(12, updatedAt);
            statement.executeUpdate();
        }
    }

    private List<ResumeVersionView> listByUserId(Connection connection, long userId) throws Exception {
        List<ResumeVersionView> result = new ArrayList<>();
        try (PreparedStatement statement = connection.prepareStatement(
            "SELECT id,name,base_template_id,company,position,jd_text,sheet_html,notes,linked_application_id,created_at,updated_at "
                + "FROM resume_studio_versions WHERE user_id=? ORDER BY updated_at DESC, created_at DESC"
        )) {
            statement.setLong(1, userId);
            try (ResultSet rows = statement.executeQuery()) {
                while (rows.next()) result.add(readRow(rows));
            }
        }
        return result;
    }

    private ResumeVersionView findOne(Connection connection, long userId, String id) throws Exception {
        try (PreparedStatement statement = connection.prepareStatement(
            "SELECT id,name,base_template_id,company,position,jd_text,sheet_html,notes,linked_application_id,created_at,updated_at "
                + "FROM resume_studio_versions WHERE id=? AND user_id=?"
        )) {
            statement.setString(1, id);
            statement.setLong(2, userId);
            try (ResultSet rows = statement.executeQuery()) {
                if (!rows.next()) throw new StudioNotFoundException("简历版本不存在");
                return readRow(rows);
            }
        }
    }

    private ResumeVersionView readRow(ResultSet rows) throws Exception {
        long created = rows.getLong("created_at");
        long updated = rows.getLong("updated_at");
        return new ResumeVersionView(
            rows.getString("id"),
            rows.getString("name"),
            rows.getString("base_template_id"),
            rows.getString("company"),
            rows.getString("position"),
            rows.getString("jd_text"),
            rows.getString("sheet_html"),
            rows.getString("notes"),
            rows.getString("linked_application_id"),
            formatMillis(created),
            formatMillis(updated),
            created,
            updated
        );
    }

    private ResumeVersionView toView(String id, ResumeVersionInput input, long created, long updated) {
        return new ResumeVersionView(
            id, input.name(), input.baseTemplateId(), input.company(), input.position(),
            input.jdText(), input.sheetHtml(), input.notes(), input.linkedApplicationId(),
            formatMillis(created), formatMillis(updated), created, updated
        );
    }

    private ResumeVersionInput validateInput(ResumeVersionInput input) {
        if (input == null) throw new StudioValidationException("请求内容不能为空");
        String name = requiredMax(input.name(), 120, "版本名称");
        String baseTemplateId = requiredMax(input.baseTemplateId(), 80, "来源母版");
        String company = trimMax(input.company(), 120, "公司名称");
        String position = trimMax(input.position(), 160, "岗位名称");
        String jdText = trimMax(input.jdText(), MAX_JD_LENGTH, "目标岗位 JD");
        String sheetHtml = input.sheetHtml() == null ? "" : input.sheetHtml().trim();
        if (sheetHtml.isEmpty()) throw new StudioValidationException("简历 HTML 内容不能为空");
        if (sheetHtml.length() > MAX_HTML_LENGTH) {
            throw new StudioValidationException("简历 HTML 内容过大（包含内嵌图片时建议压缩证件照后重试）");
        }
        String notes = trimMax(input.notes(), MAX_NOTES_LENGTH, "微调备注");
        String linkedApplicationId = trimMax(input.linkedApplicationId(), 120, "关联投递");
        return new ResumeVersionInput(name, baseTemplateId, company, position, jdText, sheetHtml, notes, linkedApplicationId);
    }

    private String cleanId(String id) {
        String clean = id == null ? "" : id.trim();
        if (clean.isEmpty()) throw new StudioNotFoundException("简历版本不存在");
        return clean;
    }

    private String requiredMax(String value, int max, String label) {
        String clean = trimMax(value, max, label);
        if (clean.isEmpty()) throw new StudioValidationException(label + "不能为空");
        return clean;
    }

    private String trimMax(String value, int max, String label) {
        String clean = value == null ? "" : value.trim();
        if (clean.length() > max) throw new StudioValidationException(label + "超过最大长度限制（" + max + "）");
        return clean;
    }

    private int countByUserId(Connection connection, long userId) throws Exception {
        try (PreparedStatement statement = connection.prepareStatement(
            "SELECT COUNT(*) FROM resume_studio_versions WHERE user_id=?"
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
                if (!rows.next()) throw new StudioNotFoundException("当前账号不存在或已被停用");
                return rows.getLong(1);
            }
        }
    }

    private String formatMillis(long millis) {
        if (millis <= 0) return "";
        return TIME_FORMAT.format(Instant.ofEpochMilli(millis).atZone(SHANGHAI));
    }

    private Connection openConnection() throws Exception {
        ApplicationService.SandboxStatus status = applicationService.status();
        if (!status.enabled()) throw new ApplicationService.SandboxDisabledException(status.message());
        LegacyDatabaseUrl config = LegacyDatabaseUrl.parse(AppEnvironment.databaseUrl(environment));
        Properties properties = new Properties();
        if (config.username() != null) properties.setProperty("user", config.username());
        if (config.password() != null) properties.setProperty("password", config.password());
        properties.setProperty("ApplicationName", "job-tracker-resume-studio");
        return PooledConnections.open(config, properties);
    }

    public record ResumeVersionInput(
        String name,
        String baseTemplateId,
        String company,
        String position,
        String jdText,
        String sheetHtml,
        String notes,
        String linkedApplicationId
    ) {}

    public record ResumeVersionView(
        String id,
        String name,
        String baseTemplateId,
        String company,
        String position,
        String jdText,
        String sheetHtml,
        String notes,
        String linkedApplicationId,
        String createdAt,
        String updatedAt,
        long createdAtMillis,
        long updatedAtMillis
    ) {}

    public record ResumeTemplateInput(
        String id,
        String name,
        String category,
        String defaultTitle,
        String sheetHtml,
        boolean isOverride
    ) {}

    public record ResumeTemplateView(
        String id,
        String name,
        String category,
        String defaultTitle,
        String sheetHtml,
        boolean isOverride,
        String createdAt,
        String updatedAt,
        long createdAtMillis,
        long updatedAtMillis
    ) {}

    public record ImportResult(int importedCount, List<ResumeVersionView> items) {}

    public static class StudioValidationException extends RuntimeException {
        public StudioValidationException(String message) { super(message); }
    }

    public static class StudioNotFoundException extends RuntimeException {
        public StudioNotFoundException(String message) { super(message); }
    }
}
