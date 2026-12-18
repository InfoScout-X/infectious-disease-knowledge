package com.liubing.zhiyuan.qa.application;

import com.liubing.zhiyuan.qa.brief.VisitBriefBuilder;
import com.liubing.zhiyuan.qa.intake.IntakeProposer;
import com.liubing.zhiyuan.qa.knowledgeqa.KnowledgeQA;
import com.liubing.zhiyuan.qa.match.ClueMatcher;
import com.liubing.zhiyuan.qa.safety.SafetyEngine;
import com.liubing.zhiyuan.qa.view.ConsultationViewRenderer;

public interface ConsultationOrchestrator {
    void dispatch(
            IntakeProposer intakeProposer,
            SafetyEngine safetyEngine,
            ClueMatcher clueMatcher,
            KnowledgeQA knowledgeQA,
            VisitBriefBuilder briefBuilder,
            ConsultationViewRenderer viewRenderer
    );
}
