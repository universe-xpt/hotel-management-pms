-- 051_guest_date_of_birth.sql
-- Add date_of_birth column to guests table and sync with loyalty profile birthday_date

alter table guests
  add column if not exists date_of_birth date;

create index if not exists guests_tenant_dob_idx on guests(tenant_id, date_of_birth);

-- Sync existing loyalty birthday_dates to guests where available
update guests g
set date_of_birth = glp.birthday_date
from guest_loyalty_profiles glp
where glp.guest_id = g.id
  and glp.birthday_date is not null
  and g.date_of_birth is null;

-- Ensure triggers keep date_of_birth and guest_loyalty_profiles.birthday_date in sync
create or replace function sync_guest_birthday_loyalty()
returns trigger as $$
begin
  if new.date_of_birth is not null then
    -- Try to associate with property if one exists for this tenant
    insert into guest_loyalty_profiles (tenant_id, property_id, guest_id, birthday_date)
    select new.tenant_id, p.id, new.id, new.date_of_birth
    from properties p
    where p.tenant_id = new.tenant_id
    limit 1
    on conflict (tenant_id, guest_id) do update
    set birthday_date = excluded.birthday_date,
        updated_at = now();
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_sync_guest_birthday on guests;
create trigger trg_sync_guest_birthday
  after insert or update of date_of_birth on guests
  for each row
  execute function sync_guest_birthday_loyalty();
