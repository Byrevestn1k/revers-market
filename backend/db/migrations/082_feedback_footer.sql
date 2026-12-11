-- Preserve administrator ordering and labels, adding one protected system action.
UPDATE information_footer f
SET groups = (
  SELECT jsonb_agg(CASE WHEN group_data.items @> '[{"kind":"help"}]'::jsonb THEN
    jsonb_set(group_data.value, '{items}', group_data.items || jsonb_build_array(jsonb_build_object('kind','feedback','label','Зворотний зв''язок','visible',true)))
    ELSE group_data.value END ORDER BY group_data.position)
  FROM (SELECT value, value->'items' AS items, position FROM jsonb_array_elements(f.groups) WITH ORDINALITY AS g(value,position)) group_data
)
WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(f.groups) g, jsonb_array_elements(g->'items') i WHERE i->>'kind' = 'feedback');
