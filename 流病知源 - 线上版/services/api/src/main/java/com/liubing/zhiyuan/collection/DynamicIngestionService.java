package com.liubing.zhiyuan.collection;

public interface DynamicIngestionService {
    RunSummary run(String sourceCode, String triggerKey);

    record RunSummary(String runId, String sourceCode, String status, int fetchedCount, int newCount, int duplicateCount, int failedCount) {}
}
