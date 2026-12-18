package com.jobtracker.careerflow.web;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpStatus;
import org.springframework.mock.env.MockEnvironment;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;

class BeadAppReleaseControllerTest {
    @Test
    void returnsNotFoundWhenReleaseFilesAreMissing(@TempDir Path tempDir) throws Exception {
        BeadAppReleaseController controller = new BeadAppReleaseController(
            new MockEnvironment().withProperty("BEAD_RELEASES_DIR", tempDir.toString())
        );

        var latest = controller.latestVersion();
        assertThat(latest.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(latest.getBody()).contains("\"available\":false");

        var apk = controller.downloadLatestApk();
        assertThat(apk.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void servesVersionMetadataAndApkBinaryWhenPresent(@TempDir Path tempDir) throws Exception {
        String meta = "{\"available\":true,\"versionName\":\"1.5.15\",\"versionCode\":37}";
        byte[] apkBytes = "PK-fake-apk-payload".getBytes(StandardCharsets.UTF_8);
        Files.writeString(tempDir.resolve("version.json"), meta, StandardCharsets.UTF_8);
        Files.write(tempDir.resolve("bead-studio-latest.apk"), apkBytes);

        BeadAppReleaseController controller = new BeadAppReleaseController(
            new MockEnvironment().withProperty("BEAD_RELEASES_DIR", tempDir.toString())
        );

        var latest = controller.latestVersion();
        assertThat(latest.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(latest.getBody()).isEqualTo(meta);

        var apk = controller.downloadLatestApk();
        assertThat(apk.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(apk.getHeaders().getContentLength()).isEqualTo(apkBytes.length);
        assertThat(apk.getHeaders().getContentDisposition().getFilename()).isEqualTo("douge-workbench-latest.apk");
    }
}
