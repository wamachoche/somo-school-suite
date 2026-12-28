-- Notices can be addressed to teachers only.
alter table announcements drop constraint if exists announcements_audience_check;
alter table announcements
  add constraint announcements_audience_check
  check (audience in ('All', 'Learners & Parents', 'Parents', 'Teachers'));
