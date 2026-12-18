package com.jobtracker.careerflow.database;

import com.jobtracker.careerflow.application.ApplicationDocumentMutator;
import com.jobtracker.careerflow.compat.LegacyPasswordVerifier;
import com.jobtracker.careerflow.compat.LegacySecretCrypto;
import com.jobtracker.careerflow.compat.LegacySecretCryptoWriter;
import com.jobtracker.careerflow.config.DatabaseSchemaInitializer;
import com.jobtracker.careerflow.event.EventDocumentMutator;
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

class GroupAndReminderServiceTest {
    @Test
    void supportsFullGroupLifecycleUsernameUniquenessSharedSchedulesAndConfigReminders() throws Exception {
        Path dbDir = Path.of("target", "group-reminder-tests", UUID.randomUUID().toString());
        Files.createDirectories(dbDir);
        Path dbFile = dbDir.resolve("group-reminder-test.db");
        MockEnvironment environment = new MockEnvironment()
            .withProperty("DATABASE_URL", "sqlite:" + dbFile.toAbsolutePath())
            .withProperty("POC_ADMIN_SANDBOX_ENABLED", "true")
            .withProperty("ADMIN_EMAIL", "admin@example.com")
            .withProperty("ALLOW_REGISTRATION", "true")
            .withProperty("ENCRYPTION_KEY", "0123456789abcdef0123456789abcdef");

        new DatabaseSchemaInitializer(environment).run(new DefaultApplicationArguments());

        ObjectMapper mapper = new ObjectMapper();
        LegacyPasswordVerifier passwords = new LegacyPasswordVerifier();
        ApplicationService appService = new ApplicationService(environment, mapper, new ApplicationDocumentMutator(mapper));
        AccountService accountService = new AccountService(environment, appService, passwords);
        GroupService groupService = new GroupService(environment, appService);
        EventService eventService = new EventService(environment, appService, new EventDocumentMutator(mapper));
        LegacySecretCrypto crypto = new LegacySecretCrypto();
        AdminService adminService = new AdminService(
            environment, mapper, appService, passwords, crypto, new LegacySecretCryptoWriter(crypto)
        );
        ConfigReminderService reminderService = new ConfigReminderService(environment, mapper, appService, adminService);

        // 1. Register users & verify default ungrouped state + username uniqueness
        var admin = accountService.register("admin@example.com", "admin-password-123", "");
        var alice = accountService.register("alice@example.com", "alice-password-123", "");
        var bob = accountService.register("bob@example.com", "bob-password-12345", "");
        // Another user with same email prefix gets auto-deduplicated display name
        var alice2 = accountService.register("alice@other.example", "alice2-password-123", "");
        assertThat(alice2.displayName()).isNotEqualToIgnoringCase(alice.displayName());

        // Duplicate username on profile update is rejected
        assertThatThrownBy(() -> accountService.updateProfile("bob@example.com", alice.displayName(), null))
            .isInstanceOf(AccountService.AccountConflictException.class)
            .hasMessageContaining("已被使用");
        // Duplicate username on admin rename is rejected
        assertThatThrownBy(() -> adminService.setDisplayName("admin@example.com", bob.id(), alice.displayName()))
            .isInstanceOf(AdminService.AdminValidationException.class)
            .hasMessageContaining("已被使用");

        // Users start ungrouped
        assertThat(groupService.overview("alice@example.com", "").currentGroup()).isNull();
        assertThat(groupService.overview("bob@example.com", "").currentGroup()).isNull();

        // 2. Create group with duplicate-name check
        var createdGroup = groupService.createGroup("alice@example.com", "后端冲刺组");
        long groupId = Long.parseLong(createdGroup.groupId());
        assertThatThrownBy(() -> groupService.createGroup("bob@example.com", "后端冲刺组"))
            .isInstanceOf(GroupService.GroupConflictException.class)
            .hasMessageContaining("同名小组");

        // 3. Browse & search groups, request join, creator approves
        var bobSearch = groupService.overview("bob@example.com", "冲刺");
        assertThat(bobSearch.groups()).extracting(GroupService.GroupSummary::name).containsExactly("后端冲刺组");
        var joinReq = groupService.requestJoin("bob@example.com", groupId);
        long requestId = Long.parseLong(joinReq.requestId());

        // Non-creator cannot approve
        assertThatThrownBy(() -> groupService.reviewJoinRequest("bob@example.com", requestId, true))
            .isInstanceOf(GroupService.GroupForbiddenException.class);

        // Creator sees incoming request and approves
        var aliceOverview = groupService.overview("alice@example.com", "");
        assertThat(aliceOverview.incomingRequests()).hasSize(1);
        groupService.reviewJoinRequest("alice@example.com", requestId, true);

        var bobAfterJoin = groupService.overview("bob@example.com", "");
        assertThat(bobAfterJoin.currentGroup()).isNotNull();
        assertThat(bobAfterJoin.currentGroup().members()).hasSize(2);

        // 4. Shared timelines include both point and range events in allEvents
        var aliceApp = appService.create("alice@example.com", new ApplicationDocumentMutator.ApplicationInput(
            "字节跳动", "后端开发", "北京", "官网", "2026-12-01", "已投递", "等待结果", ""
        ), null);
        eventService.create("alice@example.com", new EventDocumentMutator.EventInput(
            aliceApp.application().id(), "面试", "一面", "2026-12-20 14:00", "", "飞书", ""
        ));
        eventService.create("alice@example.com", new EventDocumentMutator.EventInput(
            aliceApp.application().id(), "测评", "性格测评", "2026-12-20 09:00", "2026-12-22 23:00", "线上", ""
        ));

        var bobTimelines = eventService.findTimelines("bob@example.com");
        assertThat(bobTimelines.groupName()).isEqualTo("后端冲刺组");
        assertThat(bobTimelines.users()).hasSize(2);
        var aliceTimeline = bobTimelines.users().stream()
            .filter(u -> u.email().equals("alice@example.com"))
            .findFirst().orElseThrow();
        assertThat(aliceTimeline.events()).hasSize(1); // point only
        assertThat(aliceTimeline.allEvents()).hasSize(2); // point + range

        // 5. Creator leaves -> ownership transfers to Bob; then Bob leaves -> 0 members -> group auto-deleted
        groupService.leaveGroup("alice@example.com");
        var bobSolo = groupService.overview("bob@example.com", "");
        assertThat(bobSolo.currentGroup()).isNotNull();
        assertThat(bobSolo.currentGroup().isCreator()).isTrue();

        var leaveLast = groupService.leaveGroup("bob@example.com");
        assertThat(leaveLast.message()).contains("自动删除");
        assertThat(groupService.overview("bob@example.com", "").groups()).isEmpty();

        // Can re-create same group name after auto-deletion
        var recreated = groupService.createGroup("bob@example.com", "后端冲刺组");
        assertThat(recreated.ok()).isTrue();

        // 6. Admin sends config reminder -> user sees it on entry -> acknowledges it
        adminService.sendConfigReminder("admin@example.com", alice.id(), List.of("api", "mail"), "请先配置邮箱同步");
        var pending = reminderService.pendingForUser("alice@example.com");
        assertThat(pending.reminders()).hasSize(1);
        assertThat(pending.reminders().getFirst().missingItems()).containsExactly("api", "mail");
        assertThat(pending.reminders().getFirst().note()).isEqualTo("请先配置邮箱同步");

        reminderService.acknowledge("alice@example.com", null, true);
        assertThat(reminderService.pendingForUser("alice@example.com").reminders()).isEmpty();
    }
}
