package com.liubing.zhiyuan.knowledge;

public interface KnowledgePublisher {
    PublishResult publish(String articleId, int version, int lockVersion, String operatorId, String note);

    record PublishResult(String articleId, int version, long indexEpoch) {}
}
