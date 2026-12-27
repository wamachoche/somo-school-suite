-- Each school can choose the letters at the front of its admission numbers,
-- for example NGO in NGO/26/001. Every existing school keeps SOM.
alter table schools add column if not exists adm_prefix text not null default 'SOM';
alter table schools drop constraint if exists schools_adm_prefix_chk;
alter table schools add constraint schools_adm_prefix_chk check (adm_prefix ~ '^[A-Z][A-Z0-9]{1,5}$');
