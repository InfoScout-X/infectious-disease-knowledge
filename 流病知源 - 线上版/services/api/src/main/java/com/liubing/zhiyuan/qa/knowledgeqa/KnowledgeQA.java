package com.liubing.zhiyuan.qa.knowledgeqa;

import java.util.List;

public interface KnowledgeQA {
    KnowledgeResult answer(KnowledgeQuery query);

    record KnowledgeQuery(String question, String subject, List<String> verifiedFactTexts) {}

    record KnowledgeResult(String status, String text, boolean aiGenerated) {}
}
