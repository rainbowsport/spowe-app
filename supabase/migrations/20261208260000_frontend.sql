-- =====================================================================
-- SPOWE 2027 – Ergänzungen für das Frontend
--
--   1  Schutz: Angaben aus dem Ticket kann man in der App nicht selbst ändern
--   2  Infos: FAQ, Kontakte (OK, Awareness, Notfall), Texte (Awareness, Notfall, Anreise)
--   3  Funktionen für die App: eigener Status, OK-Übersicht, Konflikte, Zimmerplanung,
--      Klärungen zuordnen, Personensuche am Desk, Teilnehmendenliste für Talents,
--      Bar-Saldo, Küchenzahlen
--   4  Schichtbelegung als Zahlen (wie termin_belegung)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1  Schutz der Ticket-Angaben
--    person_update_self erlaubt das Ändern der eigenen Zeile. Name, E-Mail und Rabattcode
--    kommen aber aus Eventfrog bzw. dem Login und bleiben dort.
-- ---------------------------------------------------------------------
create or replace function person_schutz() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') and not hat_rolle(array['ok', 'hospitality']::rolle[]) then
    if new.email          is distinct from old.email
    or new.rabattcode     is distinct from old.rabattcode
    or new.auth_user_id   is distinct from old.auth_user_id
    or new.vorname        is distinct from old.vorname
    or new.nachname       is distinct from old.nachname
    or new.kalender_token is distinct from old.kalender_token then
      raise exception 'Name und E-Mail kommen aus deinem Ticket. Für Änderungen melde dich bei sportweekend@rainbowsport.ch';
    end if;
  end if;
  return new;
end $$;
create trigger person_schutz before update on person
  for each row execute function person_schutz();

-- ---------------------------------------------------------------------
-- 2  Infos
-- ---------------------------------------------------------------------
create type info_gruppe as enum ('allgemein', 'ok', 'awareness', 'notfall');

create table info_kontakt (
  id              uuid primary key default gen_random_uuid(),
  gruppe          info_gruppe not null,
  name            text not null,
  funktion_de     text,
  funktion_en     text,
  telefon         text,                    -- nur Nummern, die öffentlich sein dürfen (Diensthandy)
  email           text,
  erreichbar_de   text,                    -- z. B. «Fr 16–02 Uhr, Sa 08–02 Uhr, Sa ab 22 Uhr an der Party»
  erreichbar_en   text,
  erkennbar_de    text,                    -- z. B. «lila Lanyard mit Awareness-Badge»
  erkennbar_en    text,
  nur_fuer_rollen rolle[],                 -- null = alle mit Login; z. B. {crew,extended_crew,captain,ok}
  reihenfolge     int not null default 0,
  aktiv           boolean not null default true
);

create table info_faq (
  id          uuid primary key default gen_random_uuid(),
  kategorie   text not null default 'allgemein'
              check (kategorie in ('allgemein', 'anreise', 'zimmer', 'programm', 'essen', 'app', 'awareness')),
  frage_de    text not null,
  antwort_de  text not null,
  frage_en    text,
  antwort_en  text,
  oeffentlich boolean not null default false,   -- auch ohne Login sichtbar (Login-Seite)
  reihenfolge int not null default 0,
  aktiv       boolean not null default true
);

create table info_text (
  code         text primary key check (code in ('awareness', 'notfall', 'anreise', 'verhaltenskodex')),
  titel_de     text not null,
  titel_en     text,
  text_de      text not null,
  text_en      text,
  geaendert_am timestamptz not null default now()
);
create trigger info_text_geaendert before update on info_text
  for each row execute function setze_geaendert_am();

alter table info_kontakt enable row level security;
alter table info_faq     enable row level security;
alter table info_text    enable row level security;

create policy kontakt_read on info_kontakt for select to authenticated
  using (aktiv and (nur_fuer_rollen is null
                    or exists (select 1 from rolle_zuordnung r where r.person_id = current_person_id()
                                                               and r.rolle = any (nur_fuer_rollen)))
         or hat_rolle(array['ok']::rolle[]));
create policy kontakt_write on info_kontakt for all to authenticated
  using (hat_rolle(array['ok']::rolle[])) with check (hat_rolle(array['ok']::rolle[]));

create policy faq_read on info_faq for select to authenticated using (aktiv or hat_rolle(array['ok']::rolle[]));
create policy faq_anon on info_faq for select to anon using (aktiv and oeffentlich);
create policy faq_write on info_faq for all to authenticated
  using (hat_rolle(array['ok']::rolle[])) with check (hat_rolle(array['ok']::rolle[]));
grant select on info_faq to anon;

create policy text_read on info_text for select to authenticated using (true);
create policy text_anon on info_text for select to anon using (code in ('anreise', 'verhaltenskodex'));
create policy text_write on info_text for all to authenticated
  using (hat_rolle(array['ok']::rolle[])) with check (hat_rolle(array['ok']::rolle[]));
grant select on info_text to anon;

-- Startinhalte (vom OK zu prüfen; Namen und Nummern der Personen in der App unter OK → Infos erfassen)
insert into info_kontakt (gruppe, name, funktion_de, funktion_en, email, reihenfolge) values
  ('allgemein', 'OK SPOWE 2027', 'Fragen zum Weekend, Tickets, Zimmer', 'Questions about the weekend, tickets, rooms',
   'sportweekend@rainbowsport.ch', 1);

insert into info_kontakt (gruppe, name, funktion_de, funktion_en, telefon, reihenfolge) values
  ('notfall', 'Sanität',                 'Medizinischer Notfall',            'Medical emergency',          '144',  1),
  ('notfall', 'Polizei',                 'Polizei',                          'Police',                      '117',  2),
  ('notfall', 'Feuerwehr',               'Feuer',                            'Fire',                        '118',  3),
  ('notfall', 'Europäischer Notruf',     'Alle Notfälle, auch auf Englisch', 'All emergencies, in English', '112',  4),
  ('notfall', 'Rega',                    'Rettungshelikopter',               'Air rescue',                  '1414', 5),
  ('notfall', 'Tox Info Suisse',         'Vergiftungen',                     'Poisoning',                   '145',  6),
  ('notfall', 'Die Dargebotene Hand',    'Gespräch in schwierigen Momenten', 'Someone to talk to',          '143',  7);

-- Platzhalter: inaktiv, bis das OK Namen und Diensthandy erfasst und sie aktiviert
insert into info_kontakt (gruppe, name, funktion_de, funktion_en, reihenfolge, aktiv) values
  ('ok', 'Name erfassen', 'Projektleitung & Finanzen',   'Project lead & finance',          1, false),
  ('ok', 'Name erfassen', 'Sportprogramm & Talents',     'Sports programme & talents',      2, false),
  ('ok', 'Name erfassen', 'Logistik & Hospitality',      'Logistics & hospitality',         3, false),
  ('ok', 'Name erfassen', 'Community & Kommunikation',   'Community & communication',       4, false),
  ('awareness', 'Name erfassen', 'Awareness-Koordination', 'Awareness coordination',        1, false),
  ('awareness', 'Name erfassen', 'Awareness-Team',         'Awareness team',                2, false);

insert into info_text (code, titel_de, titel_en, text_de, text_en) values
('awareness', 'Awareness', 'Awareness',
'Am SPOWE sollen sich alle sicher und willkommen fühlen – egal wie sportlich, wie bekannt oder zum wievielten Mal dabei.

Wenn dir etwas unangenehm ist, du dich bedrängt fühlst oder etwas beobachtest: Sprich das Awareness-Team an. Wir hören zu, glauben dir und entscheiden gemeinsam mit dir, was passiert. Nichts geschieht ohne dein Einverständnis.

Du erreichst uns persönlich vor Ort, über das Diensthandy (siehe unten) oder per Mail. Ein ruhiger Raum ist während des ganzen Weekends frei von Programm.

Mitmachen ist immer freiwillig: Party, Spiele, Kennenlerntische und Fotos.',
'Everyone at SPOWE should feel safe and welcome – however sporty you are, however many people you know, whether it''s your first time or your tenth.

If something makes you uncomfortable, you feel pressured or you notice something: talk to the awareness team. We listen, we believe you and we decide together with you what happens next. Nothing happens without your consent.

You can reach us in person on site, via the team phone (see below) or by email. A quiet room stays free of programme for the whole weekend.

Taking part is always voluntary: party, games, friendship tables and photos.'),
('verhaltenskodex', 'Verhaltenskodex', 'Code of conduct',
'Respekt: Wir begegnen allen auf Augenhöhe, unabhängig von Identität, Körper, Herkunft und Leistung.
Konsens: Ein Nein ist ein Nein. Wer unsicher ist, fragt.
Fotos: Nur mit Einverständnis der abgebildeten Personen. Wer kein Foto möchte, sagt es uns beim Check-in.
Sicherheit: Anweisungen der Talents und der Crew gelten, besonders im Hallenbad, an der Kletterwand und draussen.
Alkohol: Bitte mit Mass. Sport und Alkohol vertragen sich schlecht.
Wer gegen den Kodex verstösst, kann vom Weekend ausgeschlossen werden.',
'Respect: we treat everyone as equals, regardless of identity, body, origin or ability.
Consent: no means no. If in doubt, ask.
Photos: only with the consent of the people in them. If you don''t want to be photographed, tell us at check-in.
Safety: follow the instructions of talents and crew, especially at the pool, the climbing wall and outdoors.
Alcohol: please in moderation. Sport and alcohol don''t mix well.
Anyone who breaks this code can be excluded from the weekend.'),
('notfall', 'Im Notfall', 'In an emergency',
'1. Ruhe bewahren, Eigenschutz beachten.
2. Lebensgefahr: sofort 144 (Sanität) oder 112 anrufen. Adresse: Sportzentrum Kerenzerberg, Filzbach GL.
3. Erste Hilfe leisten oder holen. Sanitätsmaterial und Defibrillator (AED) an der Rezeption des Sportzentrums.
4. Danach eine Person aus dem OK oder der Crew informieren.',
'1. Stay calm, keep yourself safe.
2. Life-threatening: call 144 (ambulance) or 112 straight away. Address: Sportzentrum Kerenzerberg, Filzbach GL.
3. Give or fetch first aid. First-aid kit and defibrillator (AED) at the sports centre reception.
4. Then let someone from the organising team or crew know.'),
('anreise', 'Anreise', 'Getting there',
'Sportzentrum Kerenzerberg, Filzbach GL, oberhalb des Walensees.
Mit dem ÖV: Verbindung auf sbb.ch bis «Filzbach» suchen. Prüfe am Sonntag deine Rückfahrt rechtzeitig.
Mit dem Auto oder Velo: Parkplätze und Veloabstellplätze beim Sportzentrum. Gib im Pre-Check-in an, wie du anreist, damit wir planen können.
Check-in am Freitag ab 16:00 Uhr.',
'Sportzentrum Kerenzerberg, Filzbach GL, above Lake Walen.
By public transport: look up a connection to «Filzbach» on sbb.ch. Check your return journey on Sunday in good time.
By car or bike: parking and bike stands at the sports centre. Tell us in the pre-check-in how you are travelling so we can plan.
Check-in on Friday from 4 pm.');

insert into info_faq (kategorie, frage_de, antwort_de, frage_en, antwort_en, oeffentlich, reihenfolge) values
('app', 'Wie melde ich mich in der App an?',
 'Mit der E-Mail-Adresse, mit der du dein Ticket gekauft hast. Du bekommst einen Link per Mail, ein Passwort gibt es nicht.',
 'How do I log in to the app?',
 'With the email address you used to buy your ticket. We send you a link by email – there is no password.', true, 1),
('app', 'Ich bekomme keinen Login-Link.',
 'Schau im Spam-Ordner nach und prüfe, ob du die gleiche Adresse wie beim Ticketkauf verwendest. Hat jemand anderes dein Ticket für dich gekauft, melde dich bei sportweekend@rainbowsport.ch.',
 'I don''t receive a login link.',
 'Check your spam folder and make sure you use the same address as when buying the ticket. If someone else bought your ticket, contact sportweekend@rainbowsport.ch.', true, 2),
('anreise', 'Wann und wo ist der Check-in?',
 'Am Freitag ab 16:00 Uhr im Sportzentrum Kerenzerberg. Mit erledigtem Pre-Check-in nimmst du die Fast Lane: QR-Code zeigen, Schlüssel und Badge abholen, fertig.',
 'When and where is check-in?',
 'On Friday from 4 pm at Sportzentrum Kerenzerberg. If you completed the pre-check-in, you use the fast lane: show your QR code, collect key and badge, done.', true, 3),
('zimmer', 'In welchem Zimmer schlafe ich?',
 'Das erfährst du beim Check-in zusammen mit deinem Schlüssel. Deine Zimmerwünsche aus der Anmeldung berücksichtigen wir so gut wie möglich.',
 'Which room am I in?',
 'You''ll find out at check-in when you get your key. We take your room wishes from registration into account as far as possible.', true, 4),
('zimmer', 'Kann ich meinen Zimmerwunsch noch ändern?',
 'Ja, bis wir die Zimmer planen. Schreib uns an sportweekend@rainbowsport.ch.',
 'Can I still change my room wish?',
 'Yes, until we plan the rooms. Write to sportweekend@rainbowsport.ch.', false, 5),
('programm', 'Wie buche ich Lektionen?',
 'Unter «Programm» siehst du alle Angebote. Sobald die Buchung offen ist, buchst du mit einem Tippen. Ist eine Lektion voll, kommst du auf die Warteliste.',
 'How do I book sessions?',
 'Under «Programme» you see all sessions. Once booking opens, you book with one tap. If a session is full, you join the waiting list.', true, 6),
('programm', 'Wie funktioniert die Warteliste?',
 'Wird ein Platz frei, bekommst du ihn angeboten (Mail, am Weekend auch SMS). Du hast dann eine Frist zum Annehmen, sonst geht er an die nächste Person.',
 'How does the waiting list work?',
 'When a place becomes free, it is offered to you (email, and SMS during the weekend). You then have a deadline to accept, otherwise it goes to the next person.', false, 7),
('programm', 'Ich kann doch nicht an eine Lektion.',
 'Bitte storniere sie unter «Meine Buchungen», bis die Lektion beginnt. So rückt jemand von der Warteliste nach.',
 'I can''t make a session after all.',
 'Please cancel it under «My bookings» before it starts, so someone from the waiting list can take your place.', false, 8),
('allgemein', 'Kann ich mein Ticket stornieren oder übertragen?',
 'Stornierung und Übertragung laufen über Eventfrog und die Bedingungen in den AGB. Die App übernimmt die Änderung automatisch.',
 'Can I cancel or transfer my ticket?',
 'Cancellation and transfer go through Eventfrog under the terms and conditions. The app picks up the change automatically.', true, 9),
('essen', 'Wann gibt es Essen?',
 'Frühstück 06:45–08:30, Mittagessen 12:15–13:15, Abendessen 18:15–19:15 Uhr im Restaurant des Sportzentrums.',
 'When are meals?',
 'Breakfast 6:45–8:30, lunch 12:15–1:15 pm, dinner 6:15–7:15 pm in the sports centre restaurant.', true, 10),
('essen', 'Ich habe eine Unverträglichkeit.',
 'Trage sie im Pre-Check-in ein. Nur das Hospitality-Team und die Küche sehen diese Angabe, und wir löschen sie nach dem Weekend.',
 'I have a food intolerance.',
 'Enter it in the pre-check-in. Only the hospitality team and the kitchen see it, and we delete it after the weekend.', false, 11),
('app', 'Warum bekomme ich SMS?',
 'Nur am Weekend und nur für Dringendes: ein frei gewordener Platz, eine abgesagte Lektion, deine Crew-Schicht. Du kannst SMS unter «Profil» ausschalten; Notfallmeldungen kommen trotzdem.',
 'Why do I get text messages?',
 'Only during the weekend and only for urgent things: a free place, a cancelled session, your crew shift. You can turn SMS off under «Profile»; emergency messages still come through.', false, 12),
('app', 'Wie kommen meine Lektionen in meinen Kalender?',
 'Unter «Profil» → «Kalender abonnieren». Dein Kalender aktualisiert sich dann von selbst, auch wenn du umbuchst.',
 'How do I get my sessions into my calendar?',
 'Under «Profile» → «Subscribe to calendar». Your calendar then updates by itself, even when you change bookings.', false, 13),
('app', 'Wer sieht mein Profil unter «Leute»?',
 'Niemand, solange du es nicht selbst einschaltest. Eingeschaltet sehen es nur Personen mit Ticket, nie die Öffentlichkeit. 30 Tage nach dem Weekend löschen wir es, ausser du willst es behalten.',
 'Who can see my profile under «People»?',
 'Nobody, unless you switch it on yourself. When switched on, only people with a ticket can see it – never the public. We delete it 30 days after the weekend unless you choose to keep it.', false, 14),
('awareness', 'An wen wende ich mich, wenn etwas nicht okay ist?',
 'An das Awareness-Team: persönlich, über das Diensthandy oder per Mail. Alles unter «Infos» → «Awareness».',
 'Who do I talk to if something isn''t okay?',
 'The awareness team: in person, via the team phone or by email. Everything is under «Info» → «Awareness».', true, 15);

-- ---------------------------------------------------------------------
-- 3  Funktionen für die App
-- ---------------------------------------------------------------------

-- Alles, was der eigene Startscreen braucht, in einem Aufruf. Bewusst OHNE Zimmer.
create or replace function mein_status() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'person', jsonb_build_object('id', p.id, 'vorname', p.vorname, 'nachname', p.nachname,
                                 'anzeigename', p.anzeigename, 'pronomen', p.pronomen, 'email', p.email,
                                 'telefon', p.telefon, 'sprache', p.sprache),
    'rollen', (select coalesce(jsonb_agg(distinct rz.rolle), '[]') from rolle_zuordnung rz where rz.person_id = p.id),
    'bereiche', (select coalesce(jsonb_agg(distinct rz.bereich) filter (where rz.bereich is not null), '[]')
                   from rolle_zuordnung rz where rz.person_id = p.id),
    'tickets', (select coalesce(jsonb_agg(jsonb_build_object(
                         'nr', t.eventfrog_ticket_nr, 'kategorie', k.name, 'art', k.art,
                         'mit_uebernachtung', k.mit_uebernachtung,
                         'zimmer_kategorie', zk.name_de, 'zimmer_kategorie_en', zk.name_en,
                         'gueltig_von', k.gueltig_von, 'gueltig_bis', k.gueltig_bis)
                       order by k.art, k.name), '[]')
                  from ticket t join ticket_kategorie_def k on k.id = t.kategorie_id
                  left join zimmer_kategorie zk on zk.code = k.zimmer_kategorie
                 where t.person_id = p.id and t.status = 'gueltig'),
    'naechte', (select coalesce(jsonb_agg(pn.nacht order by pn.nacht), '[]') from person_nacht pn where pn.person_id = p.id),
    'fehlt', (select coalesce(to_jsonb(array_remove(f.fehlt, 'zimmer')), '[]') from fast_lane_bereit f where f.person_id = p.id),
    'pre_checkin_am', (select l.pre_checkin_abgeschlossen_am from profil_logistik l where l.person_id = p.id),
    'precheckin_frist', (select wert from app_einstellung where schluessel = 'precheckin_frist'),
    'checkin', (select c.status from checkin c where c.person_id = p.id),
    'credit_chf', (select coalesce(sum(betrag_chf), 0) from credit_buchung cb where cb.person_id = p.id),
    'einwilligungen', (select coalesce(jsonb_object_agg(e.art, e.erteilt), '{}') from einwilligung_aktuell e where e.person_id = p.id),
    'sms_an', (select coalesce((select e.erteilt from einwilligung_aktuell e where e.person_id = p.id and e.art = 'sms'), true)),
    'onboarding_fertig', (p.anzeigename is not null or p.pronomen is not null),
    'social_sichtbar', (select coalesce(s.sichtbar, false) from social_profil s where s.person_id = p.id)
  )
  from person p where p.id = current_person_id()
$$;

-- Live-Übersicht fürs OK (nur Zahlen)
create or replace function ok_uebersicht() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not hat_rolle(array['ok', 'hospitality', 'programme', 'captain']::rolle[]) then raise exception 'Keine Berechtigung'; end if;
  with tn as (
    select t.person_id, k.name from ticket t join ticket_kategorie_def k on k.id = t.kategorie_id
     where t.status = 'gueltig' and k.art = 'teilnahme' and t.person_id is not null)
  select jsonb_build_object(
    'personen',          (select count(distinct person_id) from tn),
    'pro_kategorie',     (select coalesce(jsonb_object_agg(name, n), '{}') from (select name, count(*) n from tn group by name) x),
    'ohne_person',       (select count(*) from ticket where status = 'gueltig' and person_id is null),
    'mit_login',         (select count(*) from person p where auth_user_id is not null and exists (select 1 from tn where tn.person_id = p.id)),
    'pre_checkin',       (select count(*) from profil_logistik l where pre_checkin_abgeschlossen_am is not null
                            and exists (select 1 from tn where tn.person_id = l.person_id)),
    'fast_lane_bereit',  (select count(*) from fast_lane_bereit f join (select distinct person_id from tn) x on x.person_id = f.person_id where f.bereit),
    'eingecheckt',       (select count(*) from checkin where status = 'eingecheckt'),
    'help_desk',         (select count(*) from checkin where status = 'help_desk'),
    'klaerungen_offen',  (select count(*) from sync_klaerung where erledigt_am is null),
    'letzter_sync',      (select max(beendet_am) from sync_lauf),
    'sync_fehler',       (select fehler from sync_lauf order by gestartet_am desc limit 1),
    'mails_wartend',     (select count(*) from mail_ausgang where status in ('wartend', 'in_arbeit')),
    'mails_fehler',      (select count(*) from mail_ausgang where status = 'fehler'),
    'sms_wartend',       (select count(*) from sms_ausgang where status in ('wartend', 'in_arbeit')),
    'sms_fehler',        (select count(*) from sms_ausgang where status = 'fehler'),
    'termine_buchbar',   (select count(*) from termin where status = 'buchbar'),
    'termine_voll',      (select count(*) from termin_belegung b join termin t on t.id = b.termin_id
                           where t.status = 'buchbar' and b.kapazitaet is not null and b.belegt >= b.kapazitaet),
    'warteliste',        (select count(*) from buchung where status = 'warteliste'),
    'konflikte',         (select count(*) from konflikt),
    'angebote_neu',      (select count(*) from angebot where status = 'vorgeschlagen'),
    'zimmer_offen',      (select count(*) from person_nacht pn
                           where not exists (select 1 from zimmer_belegung z where z.person_id = pn.person_id and z.nacht = pn.nacht)),
    'social_sichtbar',   (select count(*) from social_profil where sichtbar and not ausgeblendet),
    'meldungen_offen',   (select count(*) from social_meldung where erledigt_am is null),
    'schichten_offen',   (select coalesce(sum(greatest(s.benoetigt - coalesce(sb.belegt, 0), 0)), 0)
                            from schicht s left join schicht_belegung sb on sb.schicht_id = s.id)
  ) into v;
  return v;
end $$;

create or replace function konflikte() returns setof konflikt
language plpgsql stable security definer set search_path = public as $$
begin
  if not hat_rolle(array['programme', 'ok']::rolle[]) then raise exception 'Keine Berechtigung'; end if;
  return query select * from konflikt;
end $$;

-- Zimmerplanung: eine Zeile pro Person mit Übernachtung (nur Hospitality)
create or replace function zimmer_planung()
returns table (person_id uuid, name text, pronomen text, kategorie text, zimmer_kategorie text, exklusiv boolean,
               rollen text[], naechte date[], wunsch_freitext text, barrierefrei boolean, ruhig boolean,
               belegung jsonb, matches jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if not hat_rolle(array['hospitality']::rolle[]) then raise exception 'Keine Berechtigung'; end if;
  return query
  select p.id, p.vorname || ' ' || p.nachname, p.pronomen, k.name, k.zimmer_kategorie, k.zimmer_exklusiv,
         (select array_agg(distinct rz.rolle::text) from rolle_zuordnung rz where rz.person_id = p.id),
         (select array_agg(pn.nacht order by pn.nacht) from person_nacht pn where pn.person_id = p.id),
         w.wunsch_freitext, coalesce(w.barrierefrei_noetig, false), coalesce(w.ruhebeduerfnis, false),
         (select coalesce(jsonb_agg(jsonb_build_object('id', zb.id, 'nacht', zb.nacht, 'zimmer_id', zb.zimmer_id,
                                                       'zimmer', z.nummer, 'status', zb.status) order by zb.nacht), '[]')
            from zimmer_belegung zb join zimmer z on z.id = zb.zimmer_id where zb.person_id = p.id),
         (select coalesce(jsonb_agg(jsonb_build_object('person_id', m.wunsch_person_id, 'name', pp.vorname || ' ' || pp.nachname,
                                                       'erkannt', m.erkannter_name, 'status', m.status,
                                                       'aehnlichkeit', round(m.aehnlichkeit::numeric, 2))), '[]')
            from zimmer_wunsch_match m join person pp on pp.id = m.wunsch_person_id where m.person_id = p.id)
    from person p
    join ticket t on t.person_id = p.id and t.status = 'gueltig'
    join ticket_kategorie_def k on k.id = t.kategorie_id and k.art = 'teilnahme'
    left join zimmer_wunsch w on w.person_id = p.id
   where exists (select 1 from person_nacht pn where pn.person_id = p.id)
   order by p.nachname, p.vorname;
end $$;

-- Neue Person von Hand anlegen (für Klärungen)
create or replace function person_anlegen(p_vorname text, p_nachname text, p_email text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not hat_rolle(array['ok', 'hospitality']::rolle[]) then raise exception 'Keine Berechtigung'; end if;
  insert into person (vorname, nachname, email) values (trim(p_vorname), trim(p_nachname), lower(trim(p_email)))
  returning id into v;
  return v;
end $$;

-- Klärungsfall lösen: Ticket einer Person zuordnen. Der Sync behält diese Zuordnung,
-- solange sich die E-Mail im Ticket nicht ändert.
create or replace function klaerung_zuordnen(p_klaerung uuid, p_person uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_k sync_klaerung; v_t ticket; v_kat ticket_kategorie_def;
begin
  if not hat_rolle(array['ok', 'hospitality']::rolle[]) then raise exception 'Keine Berechtigung'; end if;
  select * into v_k from sync_klaerung where id = p_klaerung;
  if not found then raise exception 'Klärung nicht gefunden'; end if;
  select * into v_t from ticket where eventfrog_ticket_nr = v_k.eventfrog_ticket_nr for update;
  if not found then raise exception 'Zu dieser Klärung gibt es (noch) kein Ticket. Nach dem nächsten Sync erneut versuchen.'; end if;
  select * into v_kat from ticket_kategorie_def where id = v_t.kategorie_id;

  if v_kat.art = 'teilnahme' and exists (
       select 1 from ticket t join ticket_kategorie_def k on k.id = t.kategorie_id
        where t.person_id = p_person and t.status = 'gueltig' and k.art = 'teilnahme' and t.id <> v_t.id) then
    raise exception 'Diese Person hat schon ein Teilnahmeticket';
  end if;

  if v_t.person_id is not null and v_t.person_id <> p_person then
    if v_kat.art = 'teilnahme' then perform gib_person_frei(v_t.person_id);
    else perform wende_zusatz_an(v_t.person_id, v_kat.id, false); end if;
  end if;

  update ticket set person_id = p_person where id = v_t.id;
  if v_t.status = 'gueltig' then
    if v_kat.art = 'teilnahme' then
      insert into rolle_zuordnung (person_id, rolle) values (p_person, v_kat.rolle) on conflict do nothing;
    else
      perform wende_zusatz_an(p_person, v_kat.id, true);
    end if;
  end if;

  update sync_klaerung set erledigt_am = now(), erledigt_von = current_person_id()
   where eventfrog_ticket_nr = v_k.eventfrog_ticket_nr and erledigt_am is null;
end $$;

-- Personensuche am Check-in-Desk (wenn jemand keinen QR-Code hat)
create or replace function desk_suche(p_q text)
returns table (person_id uuid, name text, ticket_nr text, kategorie text)
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not hat_rolle(array['crew', 'captain', 'hospitality', 'ok']::rolle[]) then raise exception 'Keine Berechtigung'; end if;
  if char_length(trim(p_q)) < 2 then return; end if;
  return query
  select p.id, p.vorname || ' ' || p.nachname || coalesce(' (' || p.anzeigename || ')', ''), t.eventfrog_ticket_nr, k.name
    from person p
    join ticket t on t.person_id = p.id and t.status = 'gueltig'
    join ticket_kategorie_def k on k.id = t.kategorie_id and k.art = 'teilnahme'
   where norm_name(p.vorname || ' ' || p.nachname || ' ' || coalesce(p.anzeigename, '') || ' ' || p.email)
         like '%' || norm_name(p_q) || '%'
   order by p.nachname, p.vorname
   limit 20;
end $$;

-- Teilnehmendenliste für das Talent eines Termins (Anwesenheit) und für Programme
create or replace function termin_teilnehmende(p_termin uuid)
returns table (buchung_id uuid, name text, pronomen text, status buchung_status, warteliste_pos int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (hat_rolle(array['programme', 'ok']::rolle[])
          or exists (select 1 from termin_talent where termin_id = p_termin and person_id = current_person_id())) then
    raise exception 'Keine Berechtigung';
  end if;
  return query
  select b.id, coalesce(nullif(p.anzeigename, ''), p.vorname) || ' ' || left(p.nachname, 1) || '.', p.pronomen,
         b.status, b.warteliste_pos
    from buchung b join person p on p.id = b.person_id
   where b.termin_id = p_termin and b.status in ('gebucht', 'angeboten', 'anwesend', 'no_show', 'warteliste')
   order by b.status, b.warteliste_pos nulls first, 2;
end $$;

-- Saldo an der Bar
create or replace function credit_saldo_von(p_person uuid) returns numeric
language plpgsql stable security definer set search_path = public as $$
begin
  if not (hat_rolle_bereich('crew', 'bar') or hat_rolle_bereich('captain', 'bar') or hat_rolle(array['finanzen']::rolle[])) then
    raise exception 'Keine Berechtigung';
  end if;
  return (select coalesce(sum(betrag_chf), 0) from credit_buchung where person_id = p_person);
end $$;

-- Küchenzahlen (Hospitality)
create or replace function kuechen_zahlen()
returns table (tag date, art mahlzeit_art, ort text, ernaehrung ernaehrung, anzahl bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not hat_rolle(array['hospitality']::rolle[]) then raise exception 'Keine Berechtigung'; end if;
  return query select k.tag, k.art, k.ort, k.ernaehrung, k.anzahl from kuechenexport k order by 1, 2, 3, 4;
end $$;

-- ---------------------------------------------------------------------
-- 4  Schichtbelegung als Zahlen (wie termin_belegung, ohne Namen)
-- ---------------------------------------------------------------------
create or replace view schicht_belegung as
select s.id as schicht_id, s.benoetigt,
       count(e.*) filter (where e.status in ('gebucht', 'bestaetigt', 'erschienen')) as belegt
  from schicht s left join schicht_einteilung e on e.schicht_id = s.id
 group by s.id, s.benoetigt;
revoke all on schicht_belegung from anon;
grant select on schicht_belegung to authenticated;


-- Talents eines veröffentlichten Termins (nur Name auf dem Badge), für das Programm
create or replace view termin_leitung as
select tt.termin_id, tt.rolle, coalesce(nullif(p.anzeigename, ''), p.vorname) as name
  from termin_talent tt
  join termin t on t.id = tt.termin_id and t.status in ('veroeffentlicht', 'buchbar', 'laufend', 'durchgefuehrt')
  join person p on p.id = tt.person_id;
revoke all on termin_leitung from anon;
grant select on termin_leitung to authenticated;

-- ---------------------------------------------------------------------
-- Rechte
-- ---------------------------------------------------------------------
revoke execute on function person_schutz(), mein_status(), ok_uebersicht(), konflikte(), zimmer_planung(),
                           person_anlegen(text, text, text), klaerung_zuordnen(uuid, uuid), desk_suche(text),
                           termin_teilnehmende(uuid), credit_saldo_von(uuid), kuechen_zahlen()
  from public, anon;
grant execute on function mein_status(), ok_uebersicht(), konflikte(), zimmer_planung(),
                          person_anlegen(text, text, text), klaerung_zuordnen(uuid, uuid), desk_suche(text),
                          termin_teilnehmende(uuid), credit_saldo_von(uuid), kuechen_zahlen()
  to authenticated;
-- Für die Policies der neuen Tabellen nötig (anon liest öffentliche FAQ ohne Funktionsaufruf)
grant execute on function norm_name(text) to authenticated;
