package com.liubing.zhiyuan.migration;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

class FlywayMigrationValidationTest {

    private static final Path MIGRATION_DIR = Path.of("src/main/resources/db/migration");

    private static final List<String> EXPECTED_FILES = List.of(
            "V1__account_and_audit.sql",
            "V2__content_and_chunks.sql",
            "V3__collection.sql",
            "V4__policy_and_versions.sql",
            "V5__qa_and_consent.sql",
            "V6__regions_and_taxonomy_seed.sql",
            "V7__sources_and_base_templates_seed.sql"
    );

    private static final Set<String> EXPECTED_TABLES = Set.of(
            "user_account", "user_profile", "auth_session", "auth_used_refresh",
            "admin_user", "review_audit_log", "llm_call_log", "safety_incident",
            "pathogen_taxonomy", "knowledge_article", "knowledge_article_version",
            "knowledge_chunk", "knowledge_embedding", "knowledge_index_state",
            "source_registry", "ingestion_run", "raw_document", "raw_document_payload",
            "dynamic_item", "dynamic_item_region",
            "fact_dictionary", "policy_release", "policy_active", "match_profile", "disease_feature",
            "qa_consultation", "qa_consent", "qa_input", "qa_safety", "qa_match",
            "qa_candidate", "qa_knowledge", "qa_citation", "qa_brief", "qa_intake_result",
            "qa_feedback", "qa_deleted_key",
            "region"
    );

    @Test
    void allSevenMigrationsExistAndCoverAll38TablesAndInvariants() throws IOException {
        Set<String> foundTables = new TreeSet<>();
        Pattern createTablePattern = Pattern.compile("CREATE\\s+TABLE\\s+([a-z0-9_]+)\\s*\\(", Pattern.CASE_INSENSITIVE);
        StringBuilder allSql = new StringBuilder();

        for (String file : EXPECTED_FILES) {
            Path path = MIGRATION_DIR.resolve(file);
            assertThat(path).exists();
            String sql = Files.readString(path, StandardCharsets.UTF_8);
            allSql.append(sql).append('\n');

            Matcher matcher = createTablePattern.matcher(sql);
            while (matcher.find()) {
                foundTables.add(matcher.group(1));
            }
        }

        assertThat(foundTables).containsExactlyInAnyOrderElementsOf(new TreeSet<>(EXPECTED_TABLES));
        assertThat(foundTables).hasSize(38);

        String combined = allSql.toString();
        assertThat(combined).contains("CHARACTER SET ascii COLLATE ascii_bin");
        assertThat(combined).contains("DATETIME(3)");
        assertThat(combined).doesNotContain("DATETIME(6)");
        assertThat(combined).doesNotContainIgnoringCase("INSERT INTO policy_active");
        assertThat(combined).doesNotContainIgnoringCase("INSERT INTO knowledge_article");
        assertThat(combined).doesNotContainIgnoringCase("AUTO_INCREMENT");
    }
}
