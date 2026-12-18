package com.jobtracker.careerflow.web;

import com.jobtracker.careerflow.config.AppEnvironment;
import org.springframework.core.env.Environment;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

@RestController
@RequestMapping("/api/bead-app")
public class BeadAppReleaseController {
    private static final String VERSION_FILE = "version.json";
    private static final String APK_FILE = "bead-studio-latest.apk";
    private static final MediaType APK_MEDIA_TYPE = MediaType.parseMediaType("application/vnd.android.package-archive");

    private final Path releasesDir;

    public BeadAppReleaseController(Environment environment) {
        String configured = AppEnvironment.beadReleasesDir(environment);
        this.releasesDir = (configured != null && !configured.isBlank())
            ? Path.of(configured).toAbsolutePath().normalize()
            : Path.of("releases").toAbsolutePath().normalize();
    }

    @GetMapping(value = "/latest", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<String> latestVersion() throws IOException {
        Path meta = releasesDir.resolve(VERSION_FILE);
        Path apk = releasesDir.resolve(APK_FILE);
        if (!Files.isRegularFile(meta) || !Files.isRegularFile(apk)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .cacheControl(CacheControl.noStore())
                .contentType(MediaType.APPLICATION_JSON)
                .body("{\"available\":false,\"message\":\"尚未发布安卓安装包\"}");
        }
        String json = Files.readString(meta, StandardCharsets.UTF_8);
        return ResponseEntity.ok()
            .cacheControl(CacheControl.noStore())
            .contentType(MediaType.APPLICATION_JSON)
            .body(json);
    }

    @GetMapping("/latest.apk")
    public ResponseEntity<Resource> downloadLatestApk() throws IOException {
        Path apk = releasesDir.resolve(APK_FILE);
        if (!Files.isRegularFile(apk)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .cacheControl(CacheControl.noStore())
                .build();
        }
        long length = Files.size(apk);
        FileSystemResource resource = new FileSystemResource(apk);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentDisposition(ContentDisposition.attachment().filename("douge-workbench-latest.apk").build());
        headers.setContentLength(length);
        return ResponseEntity.ok()
            .cacheControl(CacheControl.noStore())
            .headers(headers)
            .contentType(APK_MEDIA_TYPE)
            .body(resource);
    }
}
