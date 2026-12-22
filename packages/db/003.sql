-- Only request timestamps are needed to coordinate free-tier admission.
create table inference_attempts(at timestamptz not null default clock_timestamp());
create index on inference_attempts(at);
alter table commentary add column source text not null default 'ai' check(source in ('ai','factual'));
