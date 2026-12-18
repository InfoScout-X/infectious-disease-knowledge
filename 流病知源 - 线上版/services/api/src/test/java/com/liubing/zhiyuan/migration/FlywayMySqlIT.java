package com.liubing.zhiyuan.migration;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.testcontainers.DockerClientFactory;
import org.testcontainers.containers.MySQLContainer;

class FlywayMySqlIT {

    @Test
    void migrateAndValidateOnMySql8WhenDockerOrEnvIsAvailable() {
        String envUrl = System.getenv("LIUBING_TEST_MYSQL_URL");
        if (envUrl != null && !envUrl.isBlank()) {
            String user = System.getenv().getOrDefault("LIUBING_TEST_MYSQL_USER", "root");
            String pass = System.getenv().getOrDefault("LIUBING_TEST_MYSQL_PASSWORD", "");
            Flyway flyway = Flyway.configure()
                    .dataSource(envUrl, user, pass)
                    .locations("classpath:db/migration")
                    .load();
            flyway.migrate();
            flyway.validate();
            return;
        }

        boolean dockerAvailable;
        try {
            dockerAvailable = DockerClientFactory.instance().isDockerAvailable();
        } catch (Throwable ignored) {
            dockerAvailable = false;
        }
        Assumptions.assumeTrue(dockerAvailable, "Docker and LIUBING_TEST_MYSQL_URL not available; skipping MySQL runtime migration test.");

        try (MySQLContainer<?> mysql = new MySQLContainer<>("mysql:8.0.36")
                .withDatabaseName("liubing_test")
                .withUsername("test")
                .withPassword("test")) {
            mysql.start();
            Flyway flyway = Flyway.configure()
                    .dataSource(mysql.getJdbcUrl(), mysql.getUsername(), mysql.getPassword())
                    .locations("classpath:db/migration")
                    .load();
            flyway.migrate();
            flyway.validate();
        }
    }
}
