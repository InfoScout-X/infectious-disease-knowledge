package com.liubing.zhiyuan.auth;

public interface AuthModulePort {
    boolean isSessionActive(String sessionId);
}
