package com.liubing.zhiyuan.qa.match;

import java.util.List;
import java.util.Set;

public interface ClueMatcher {
    MatchResult match(MatchInput input);

    record MatchInput(
            Set<String> presentSymptoms,
            Set<String> absentSymptoms,
            Set<String> uncertainSymptoms,
            Set<String> presentExposures
    ) {}

    record MatchResult(String status, List<String> diseaseCodes) {}
}
