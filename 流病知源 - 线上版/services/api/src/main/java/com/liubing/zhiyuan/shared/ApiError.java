package com.liubing.zhiyuan.shared;

import java.util.List;

public record ApiError(
        String code,
        String message,
        List<Detail> details,
        String requestId,
        boolean retryable
) {
    public record Detail(String field, String reason) {}
}
