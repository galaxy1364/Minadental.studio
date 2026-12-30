create schema md_http;
revoke all on schema md_http from public, anon, authenticated, service_role;
create extension http with schema extensions;
revoke all on all functions in schema md_http from public, anon, authenticated, service_role;