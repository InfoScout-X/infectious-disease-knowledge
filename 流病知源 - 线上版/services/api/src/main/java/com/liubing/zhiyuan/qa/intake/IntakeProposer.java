package com.liubing.zhiyuan.qa.intake;

import java.util.List;

public interface IntakeProposer {
    Proposal propose(String rawQuestion, String subject, List<FactItem> verifiedFacts);

    record FactItem(String kind, String code, String state, String temporal, String text) {}

    record Proposal(List<String> suggestionIds, List<String> followUpPrompts) {}
}
