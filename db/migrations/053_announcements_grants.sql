-- 053_announcements_grants.sql
-- Ensure runtime role erp_app has read/write access to announcements table

grant select, insert, update, delete on announcements to erp_app;
