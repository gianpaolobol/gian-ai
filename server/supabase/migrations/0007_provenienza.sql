-- Prova firmata dal server della provenienza di ogni risposta: resta valida quando si riapre la chat.
-- Senza questa colonna l'app funziona lo stesso, ma una chat riaperta vale come riservata.
-- La colonna può essere scritta dall'app: non è un problema, perché conta solo la firma, che l'app non può creare.
alter table public.messaggi add column prova text check (char_length(prova) <= 120);
