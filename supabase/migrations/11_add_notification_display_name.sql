-- The advisor greets the patient by name ("Good morning, Ali"). Single-user demo row.
alter table notification_settings add column if not exists display_name text;
update notification_settings set display_name = 'Ali' where id = 1 and display_name is null;