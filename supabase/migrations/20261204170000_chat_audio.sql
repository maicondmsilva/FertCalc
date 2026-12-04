-- Chat, fase 3: mensagens de voz. Libera os tipos de áudio gravados pelos
-- navegadores (Chrome/Firefox: webm/ogg; Safari: mp4) no armazenamento dos anexos.
-- O limite de 20 MB por arquivo continua o mesmo.
update storage.buckets
   set allowed_mime_types = (
         select array_agg(distinct mime order by mime)
           from unnest(
                  coalesce(allowed_mime_types, '{}'::text[])
                  || array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac']
                ) as mime
       )
 where id = 'chat-attachments';
