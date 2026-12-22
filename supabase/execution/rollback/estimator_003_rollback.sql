-- rollback of estimator/003_guide_tables.sql (the app falls back to the seed values in mega/guide.ts)
drop table if exists est_guide_tables;
