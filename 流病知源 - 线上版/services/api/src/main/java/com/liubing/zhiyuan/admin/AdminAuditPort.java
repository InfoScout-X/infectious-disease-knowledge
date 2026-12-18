package com.liubing.zhiyuan.admin;

public interface AdminAuditPort {
    void record(String entityType, String entityId, String action, String operatorId, String operatorRole);
}
