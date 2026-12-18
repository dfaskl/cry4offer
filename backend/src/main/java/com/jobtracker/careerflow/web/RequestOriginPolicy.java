package com.jobtracker.careerflow.web;

import jakarta.servlet.http.HttpServletRequest;

import java.net.URI;

public final class RequestOriginPolicy {
    private RequestOriginPolicy() {}

    public static boolean isSameOrigin(HttpServletRequest request) {
        String origin = request.getHeader("Origin");
        if (origin == null || origin.isBlank()) return true;
        try {
            URI value = URI.create(origin);
            String forwarded = request.getHeader("X-Forwarded-Proto");
            String scheme = forwarded == null || forwarded.isBlank()
                ? request.getScheme()
                : forwarded.split(",", 2)[0].trim();
            String host = request.getHeader("Host");
            return scheme != null
                && value.getScheme() != null
                && scheme.equalsIgnoreCase(value.getScheme())
                && host != null
                && value.getRawAuthority() != null
                && host.equalsIgnoreCase(value.getRawAuthority());
        } catch (IllegalArgumentException exception) {
            return false;
        }
    }
}
