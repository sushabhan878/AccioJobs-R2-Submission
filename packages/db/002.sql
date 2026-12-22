create table auth_attempts(account text not null,at timestamptz not null default clock_timestamp());
create index on auth_attempts(account,at);
create function reject_ball_change() returns trigger language plpgsql as $$
begin
  raise exception 'Delivery history is append-only';
end
$$;
create trigger immutable_balls before update or delete on balls
for each row execute function reject_ball_change();
create view over_totals as
select match_id,innings,over_no,min(seq) as first_seq,max(seq) as last_seq,
sum((event->>'batRuns')::int+(event->>'extras')::int) as runs,
bool_or((event->>'overEnd')::boolean) as complete
from balls group by match_id,innings,over_no;
