package com.liubing.zhiyuan.qa.brief;

import java.util.List;

public interface VisitBriefBuilder {
    BriefResult build(BriefInput input);

    record BriefInput(String subject, List<String> verifiedFactTexts, String templateVersion) {}

    record BriefResult(String status, String copyText) {}
}
