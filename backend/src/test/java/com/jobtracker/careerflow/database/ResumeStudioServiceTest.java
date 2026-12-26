package com.jobtracker.careerflow.database;

import com.jobtracker.careerflow.application.ApplicationDocumentMutator;
import com.jobtracker.careerflow.compat.LegacyPasswordVerifier;
import com.jobtracker.careerflow.config.DatabaseSchemaInitializer;
import org.junit.jupiter.api.Test;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.mock.env.MockEnvironment;
import tools.jackson.databind.ObjectMapper;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ResumeStudioServiceTest {
    @Test
    void supportsCrudDuplicateImportIsolationAndValidation() throws Exception {
        Path dbDir = Path.of("target", "resume-studio-tests", UUID.randomUUID().toString());
        Files.createDirectories(dbDir);
        Path dbFile = dbDir.resolve("studio-test.db");
        MockEnvironment environment = new MockEnvironment()
            .withProperty("DATABASE_URL", "sqlite:" + dbFile.toAbsolutePath())
            .withProperty("ALLOW_REGISTRATION", "true")
            .withProperty("ENCRYPTION_KEY", "0123456789abcdef0123456789abcdef");

        new DatabaseSchemaInitializer(environment).run(new DefaultApplicationArguments());

        ObjectMapper mapper = new ObjectMapper();
        ApplicationService appService = new ApplicationService(environment, mapper, new ApplicationDocumentMutator(mapper));
        AccountService accountService = new AccountService(environment, appService, new LegacyPasswordVerifier());
        ResumeStudioService studioService = new ResumeStudioService(environment, appService);

        accountService.register("alice@example.com", "alice-password-123", "");
        accountService.register("bob@example.com", "bob-password-12345", "");

        var created = studioService.create("alice@example.com", new ResumeStudioService.ResumeVersionInput(
            "字节跳动-AI应用开发", "tpl:ai-app", "字节跳动", "AI应用开发",
            "负责 RAG 和 Agent 系统开发", "<header><h1>周家骏</h1></header>", "突出 LumaCLI 指标", "app_1"
        ));
        assertThat(created.id()).startsWith("rsv_");
        assertThat(created.name()).isEqualTo("字节跳动-AI应用开发");
        assertThat(created.company()).isEqualTo("字节跳动");

        // Bob cannot access Alice's version
        assertThatThrownBy(() -> studioService.get("bob@example.com", created.id()))
            .isInstanceOf(ResumeStudioService.StudioNotFoundException.class);

        // Update
        var updated = studioService.update("alice@example.com", created.id(), new ResumeStudioService.ResumeVersionInput(
            "字节跳动-AI应用开发-终版", "tpl:ai-app", "字节跳动", "AI应用开发",
            "负责 RAG、Agent、MCP 系统开发", "<header><h1>周家骏（已微调）</h1></header>", "补充 MCP", "app_1"
        ));
        assertThat(updated.name()).isEqualTo("字节跳动-AI应用开发-终版");
        assertThat(updated.sheetHtml()).contains("已微调");

        // Duplicate
        var copy = studioService.duplicate("alice@example.com", created.id(), null);
        assertThat(copy.id()).isNotEqualTo(created.id());
        assertThat(copy.name()).endsWith("-副本");
        assertThat(studioService.list("alice@example.com")).hasSize(2);

        // Delete
        var remaining = studioService.delete("alice@example.com", copy.id());
        assertThat(remaining).hasSize(1);

        // Import (append)
        var imported = studioService.importVersions("alice@example.com", List.of(
            new ResumeStudioService.ResumeVersionInput(
                "腾讯-Java后端", "tpl:java-backend", "腾讯", "Java后端开发",
                "Java Spring Boot Kafka Redis", "<header><h1>周家骏</h1></header>", "", ""
            )
        ), false);
        assertThat(imported.importedCount()).isEqualTo(1);
        assertThat(imported.items()).hasSize(2);
    }
}
