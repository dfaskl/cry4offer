package com.jobtracker.careerflow.database;

import com.jobtracker.careerflow.application.ApplicationDocumentMutator;
import com.jobtracker.careerflow.compat.LegacyPasswordVerifier;
import com.jobtracker.careerflow.config.DatabaseSchemaInitializer;
import org.junit.jupiter.api.Test;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.mock.env.MockEnvironment;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ResumeAttachmentServiceTest {
    @Test
    void supportsVersionedUploadDragReorderRenumberDeleteAndApplicationDefaultLinkage() throws Exception {
        Path dbDir = Path.of("target", "resume-attachment-tests", UUID.randomUUID().toString());
        Files.createDirectories(dbDir);
        Path dbFile = dbDir.resolve("resume-test.db");
        MockEnvironment environment = new MockEnvironment()
            .withProperty("DATABASE_URL", "sqlite:" + dbFile.toAbsolutePath())
            .withProperty("ALLOW_REGISTRATION", "true")
            .withProperty("ENCRYPTION_KEY", "0123456789abcdef0123456789abcdef");

        new DatabaseSchemaInitializer(environment).run(new DefaultApplicationArguments());

        ObjectMapper mapper = new ObjectMapper();
        ApplicationService appService = new ApplicationService(environment, mapper, new ApplicationDocumentMutator(mapper));
        AccountService accountService = new AccountService(environment, appService, new LegacyPasswordVerifier());
        ResumeAttachmentService resumeService = new ResumeAttachmentService(environment, appService);

        accountService.register("alice@example.com", "alice-password-123", "");
        accountService.register("bob@example.com", "bob-password-12345", "");

        // 1. Upload 3 versions -> default name is upload date (YYYY-MM-DD), custom name supported
        var v1 = resumeService.upload("alice@example.com", "后端简历_秋招.pdf", "application/pdf", "%PDF-1.4 v1".getBytes(StandardCharsets.UTF_8));
        var v2 = resumeService.upload("alice@example.com", "算法简历_精简.pdf", "application/pdf", "%PDF-1.4 v2".getBytes(StandardCharsets.UTF_8), "算法定向版");
        var v3 = resumeService.upload("alice@example.com", "最新通用简历.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx-v3".getBytes(StandardCharsets.UTF_8));

        assertThat(v1.versionNumber()).isEqualTo(1);
        assertThat(v1.displayName()).matches("\\d{4}-\\d{2}-\\d{2}");
        assertThat(v2.versionNumber()).isEqualTo(2);
        assertThat(v2.displayName()).isEqualTo("算法定向版");
        assertThat(v3.versionNumber()).isEqualTo(3);
        assertThat(resumeService.latestVersionId("alice@example.com")).contains(v3.id());

        // Rename v1 to a custom name
        var afterRename = resumeService.rename("alice@example.com", v1.id(), "后端通用简历");
        assertThat(afterRename).filteredOn(item -> item.id().equals(v1.id()))
            .extracting(ResumeAttachmentService.ResumeAttachmentView::displayName)
            .containsExactly("后端通用简历");

        // Bob cannot access Alice's resume file
        assertThatThrownBy(() -> resumeService.loadFile("bob@example.com", v1.id()))
            .isInstanceOf(ResumeAttachmentService.ResumeNotFoundException.class);

        // 2. Drag reorder preserves custom names while updating order and latest default
        var reordered = resumeService.reorder("alice@example.com", List.of(v3.id(), v1.id(), v2.id()));
        assertThat(reordered).extracting(ResumeAttachmentService.ResumeAttachmentView::id)
            .containsExactly(v3.id(), v1.id(), v2.id());
        assertThat(reordered).extracting(ResumeAttachmentService.ResumeAttachmentView::versionNumber)
            .containsExactly(1, 2, 3);
        assertThat(reordered).extracting(ResumeAttachmentService.ResumeAttachmentView::displayName)
            .containsExactly(v3.displayName(), "后端通用简历", "算法定向版");
        assertThat(resumeService.latestVersionId("alice@example.com")).contains(v2.id());

        // 3. New application without explicit resumeVersionId defaults to latest version (now v2)
        var createdApp = appService.create("alice@example.com", new ApplicationDocumentMutator.ApplicationInput(
            "字节跳动", "后端开发", "北京", "官网", "2026-12-20", "已投递", "等待结果", ""
        ), null);
        assertThat(createdApp.application().resumeVersionId()).isEqualTo(v2.id());

        // Updating application without resumeVersionId preserves existing resumeVersionId
        var updatedApp = appService.update("alice@example.com", createdApp.application().id(),
            new ApplicationDocumentMutator.ApplicationInput(
                "字节跳动", "后端开发", "上海", "官网", "2026-12-20", "已投递", "等待结果", "改了城市"
            ), createdApp.application().updatedAt());
        assertThat(updatedApp.application().resumeVersionId()).isEqualTo(v2.id());

        // Explicitly changing application resumeVersionId to v1 works
        var relinkedApp = appService.update("alice@example.com", createdApp.application().id(),
            new ApplicationDocumentMutator.ApplicationInput(
                "字节跳动", "后端开发", "上海", "官网", "2026-12-20", "已投递", "等待结果", "改了简历", v1.id()
            ), updatedApp.application().updatedAt());
        assertThat(relinkedApp.application().resumeVersionId()).isEqualTo(v1.id());

        // 4. Delete middle version (v1) -> remaining versions renumber cleanly to 1, 2 and file removed from disk
        Path v1Path = resumeService.loadFile("alice@example.com", v1.id()).filePath();
        assertThat(Files.exists(v1Path)).isTrue();
        var afterDelete = resumeService.delete("alice@example.com", v1.id());
        assertThat(afterDelete).extracting(ResumeAttachmentService.ResumeAttachmentView::id)
            .containsExactly(v3.id(), v2.id());
        assertThat(afterDelete).extracting(ResumeAttachmentService.ResumeAttachmentView::versionNumber)
            .containsExactly(1, 2);
        assertThat(Files.exists(v1Path)).isFalse();
    }
}
