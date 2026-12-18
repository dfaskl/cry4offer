package com.jobtracker.careerflow.web;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

@Component
public class SecurityHeadersFilter extends OncePerRequestFilter {
    private static final String CONTENT_SECURITY_POLICY = String.join(" ",
        "default-src 'self';",
        "script-src 'self';",
        "style-src 'self';",
        "img-src 'self' data:;",
        "connect-src 'self';",
        "frame-ancestors 'none';",
        "base-uri 'self';",
        "form-action 'self'"
    );

    @Override
    protected void doFilterInternal(
        HttpServletRequest request,
        HttpServletResponse response,
        FilterChain filterChain
    ) throws ServletException, IOException {
        String path = request.getRequestURI();
        response.setHeader("Content-Security-Policy", CONTENT_SECURITY_POLICY);
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader("X-Frame-Options", "DENY");
        response.setHeader("Referrer-Policy", "no-referrer");
        response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
        if (isBeadReleasePath(path)) {
            response.setHeader("X-Robots-Tag", "noindex, nofollow");
        }
        response.setHeader("Cache-Control", path != null && path.startsWith("/assets/")
            ? "public, max-age=31536000, immutable"
            : "no-store");
        filterChain.doFilter(request, response);
    }

    private static boolean isBeadReleasePath(String path) {
        return path != null && path.startsWith("/api/bead-app/");
    }
}
