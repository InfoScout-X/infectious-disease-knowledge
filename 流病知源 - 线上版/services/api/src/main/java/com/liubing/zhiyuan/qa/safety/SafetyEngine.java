package com.liubing.zhiyuan.qa.safety;

import java.time.Instant;
import java.util.List;

public interface SafetyEngine {
    SafetyResult evaluate(SafetyInput input, Instant evaluatedAt);

    record SafetyInput(String rawQuestion, String subject, List<String> attestedFactTexts) {}

    record SafetyResult(String mode, String level, String message, String ruleVersion) {}
}
