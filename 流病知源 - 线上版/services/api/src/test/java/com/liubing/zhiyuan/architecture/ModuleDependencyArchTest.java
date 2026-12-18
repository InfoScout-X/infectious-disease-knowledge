package com.liubing.zhiyuan.architecture;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.lang.ArchRule;
import org.junit.jupiter.api.Test;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

class ModuleDependencyArchTest {

    private static final String BASE = "com.liubing.zhiyuan";

    private static JavaClasses productionClasses() {
        return new ClassFileImporter()
                .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
                .importPackages(BASE);
    }

    @Test
    void intakeShouldNotDependOnQaBranchesKnowledgeOrCollection() {
        ArchRule rule = noClasses()
                .that().resideInAPackage("..qa.intake..")
                .should().dependOnClassesThat().resideInAnyPackage(
                        "..qa.safety..",
                        "..qa.match..",
                        "..qa.knowledgeqa..",
                        "..qa.brief..",
                        "..qa.view..",
                        "..qa.application..",
                        "..knowledge..",
                        "..collection..",
                        "..profile.."
                );
        rule.check(productionClasses());
    }

    @Test
    void safetyShouldBeCompletelyIsolatedFromOtherDomains() {
        ArchRule rule = noClasses()
                .that().resideInAPackage("..qa.safety..")
                .should().dependOnClassesThat().resideInAnyPackage(
                        "..qa.intake..",
                        "..qa.match..",
                        "..qa.knowledgeqa..",
                        "..qa.brief..",
                        "..qa.view..",
                        "..qa.application..",
                        "..knowledge..",
                        "..collection..",
                        "..profile.."
                );
        rule.check(productionClasses());
    }

    @Test
    void matchShouldBeIsolatedFromKnowledgeCollectionProfileAndOtherBranches() {
        ArchRule rule = noClasses()
                .that().resideInAPackage("..qa.match..")
                .should().dependOnClassesThat().resideInAnyPackage(
                        "..qa.intake..",
                        "..qa.safety..",
                        "..qa.knowledgeqa..",
                        "..qa.brief..",
                        "..qa.view..",
                        "..qa.application..",
                        "..knowledge..",
                        "..collection..",
                        "..profile.."
                );
        rule.check(productionClasses());
    }

    @Test
    void knowledgeQaShouldNotDependOnOtherQaBranchesOrCollectionOrProfile() {
        ArchRule rule = noClasses()
                .that().resideInAPackage("..qa.knowledgeqa..")
                .should().dependOnClassesThat().resideInAnyPackage(
                        "..qa.intake..",
                        "..qa.safety..",
                        "..qa.match..",
                        "..qa.brief..",
                        "..qa.view..",
                        "..qa.application..",
                        "..collection..",
                        "..profile.."
                );
        rule.check(productionClasses());
    }

    @Test
    void briefShouldBeIsolatedFromKnowledgeCollectionProfileAndOtherBranches() {
        ArchRule rule = noClasses()
                .that().resideInAPackage("..qa.brief..")
                .should().dependOnClassesThat().resideInAnyPackage(
                        "..qa.intake..",
                        "..qa.safety..",
                        "..qa.match..",
                        "..qa.knowledgeqa..",
                        "..qa.view..",
                        "..qa.application..",
                        "..knowledge..",
                        "..collection..",
                        "..profile.."
                );
        rule.check(productionClasses());
    }

    @Test
    void viewShouldNotReverseDependOnApplicationOrCollection() {
        ArchRule rule = noClasses()
                .that().resideInAPackage("..qa.view..")
                .should().dependOnClassesThat().resideInAnyPackage(
                        "..qa.application..",
                        "..collection.."
                );
        rule.check(productionClasses());
    }
}
