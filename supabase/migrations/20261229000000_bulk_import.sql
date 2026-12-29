-- ============================================================================
-- 20261229000000_bulk_import.sql
-- Transactional bulk import for chickens (fowl) and match logs.
--
-- Both functions are SECURITY INVOKER and derive the owner from auth.uid().
-- Every insert happens inside one function call/transaction, so any error
-- rolls back the whole batch (all-or-nothing).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.import_bulk_fowls(p_rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_i integer;
  v_row jsonb;
  v_row_label text;
  v_new_id bigint;
  v_map jsonb := '{}'::jsonb;
  v_ids bigint[] := '{}';
  v_sire_row text;
  v_dam_row text;
  v_sire_existing bigint;
  v_dam_existing bigint;
  v_sire_id bigint;
  v_dam_id bigint;
  v_birthdate date;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'Import payload must be a JSON array.';
  END IF;
  IF jsonb_array_length(p_rows) = 0 THEN
    RETURN jsonb_build_object('inserted', 0, 'ids', '[]'::jsonb);
  END IF;

  FOR v_i IN 0 .. jsonb_array_length(p_rows) - 1 LOOP
    v_row := p_rows -> v_i;
    v_row_label := COALESCE(NULLIF(btrim(v_row ->> 'row'), ''), (v_i + 2)::text);

    BEGIN
      v_sire_row := NULLIF(btrim(v_row ->> 'sire_row'), '');
      v_dam_row := NULLIF(btrim(v_row ->> 'dam_row'), '');
      v_sire_existing := NULLIF(btrim(v_row ->> 'sire_existing_id'), '')::bigint;
      v_dam_existing := NULLIF(btrim(v_row ->> 'dam_existing_id'), '')::bigint;

      IF v_sire_row IS NOT NULL THEN
        IF NOT (v_map ? v_sire_row) THEN
          RAISE EXCEPTION 'Cock (father) row % has not been inserted yet.', v_sire_row;
        END IF;
        v_sire_id := (v_map ->> v_sire_row)::bigint;
      ELSIF v_sire_existing IS NOT NULL THEN
        IF NOT EXISTS (
          SELECT 1 FROM public.fowl f
          WHERE f.id = v_sire_existing
            AND f.user_id::text = v_uid::text
        ) THEN
          RAISE EXCEPTION 'Cock (father) record % does not belong to your farm.', v_sire_existing;
        END IF;
        v_sire_id := v_sire_existing;
      ELSE
        v_sire_id := NULL;
      END IF;

      IF v_dam_row IS NOT NULL THEN
        IF NOT (v_map ? v_dam_row) THEN
          RAISE EXCEPTION 'Hen (mother) row % has not been inserted yet.', v_dam_row;
        END IF;
        v_dam_id := (v_map ->> v_dam_row)::bigint;
      ELSIF v_dam_existing IS NOT NULL THEN
        IF NOT EXISTS (
          SELECT 1 FROM public.fowl f
          WHERE f.id = v_dam_existing
            AND f.user_id::text = v_uid::text
        ) THEN
          RAISE EXCEPTION 'Hen (mother) record % does not belong to your farm.', v_dam_existing;
        END IF;
        v_dam_id := v_dam_existing;
      ELSE
        v_dam_id := NULL;
      END IF;

      v_birthdate := NULLIF(btrim(v_row ->> 'birthdate'), '')::date;

      INSERT INTO public.fowl (
        user_id,
        name,
        breed,
        gender,
        color,
        color_category,
        growth_stage,
        behavior_trait,
        eye_variant,
        birthdate,
        age,
        weight,
        height,
        leg_color,
        sire,
        dam,
        sire_id,
        dam_id,
        sire_pct,
        dam_pct,
        bloodline_pct,
        bloodline_composition,
        bird_code,
        wing_band,
        status,
        notes
      ) VALUES (
        v_uid::text,
        COALESCE(NULLIF(btrim(v_row ->> 'name'), ''), ''),
        COALESCE(NULLIF(btrim(v_row ->> 'breed'), ''), 'Unspecified Strain'),
        COALESCE(NULLIF(btrim(v_row ->> 'gender'), ''), 'Rooster'),
        COALESCE(v_row ->> 'color', ''),
        COALESCE(NULLIF(v_row ->> 'color_category', ''), 'Red'),
        COALESCE(v_row ->> 'growth_stage', ''),
        COALESCE(v_row ->> 'behavior_trait', ''),
        COALESCE(NULLIF(v_row ->> 'eye_variant', ''), 'Standard Eye'),
        v_birthdate,
        COALESCE(NULLIF(v_row ->> 'age', ''), 'N/A'),
        COALESCE(v_row ->> 'weight', ''),
        COALESCE(v_row ->> 'height', ''),
        COALESCE(NULLIF(v_row ->> 'leg_color', ''), 'N/A'),
        COALESCE(NULLIF(v_row ->> 'sire', ''), 'Foundation Stock'),
        COALESCE(NULLIF(v_row ->> 'dam', ''), 'Foundation Stock'),
        v_sire_id,
        v_dam_id,
        COALESCE((v_row ->> 'sire_pct')::numeric, 0),
        COALESCE((v_row ->> 'dam_pct')::numeric, 0),
        COALESCE((v_row ->> 'bloodline_pct')::numeric, 0),
        CASE
          WHEN jsonb_typeof(v_row -> 'bloodline_composition') = 'object'
            THEN v_row -> 'bloodline_composition'
          ELSE NULL
        END,
        NULLIF(btrim(v_row ->> 'bird_code'), ''),
        NULLIF(btrim(v_row ->> 'wing_band'), ''),
        COALESCE(NULLIF(btrim(v_row ->> 'status'), ''), 'Active'),
        NULLIF(v_row ->> 'notes', '')
      )
      RETURNING id INTO v_new_id;

      v_map := v_map || jsonb_build_object(v_row_label, v_new_id::text);
      v_ids := array_append(v_ids, v_new_id);
    EXCEPTION
      WHEN others THEN
        RAISE EXCEPTION 'Row %: %', v_row_label, SQLERRM;
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'inserted', COALESCE(array_length(v_ids, 1), 0),
    'ids', to_jsonb(v_ids)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.import_bulk_matches(p_rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_i integer;
  v_row jsonb;
  v_row_label text;
  v_new_id bigint;
  v_ids bigint[] := '{}';
  v_fowl_id bigint;
  v_fowl_name text;
  v_fowl_breed text;
  v_fowl_gender text;
  v_date date;
  v_outcome text;
  v_cock_count integer;
  v_age_category text;
  v_derby_number integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'Import payload must be a JSON array.';
  END IF;
  IF jsonb_array_length(p_rows) = 0 THEN
    RETURN jsonb_build_object('inserted', 0, 'ids', '[]'::jsonb);
  END IF;

  FOR v_i IN 0 .. jsonb_array_length(p_rows) - 1 LOOP
    v_row := p_rows -> v_i;
    v_row_label := COALESCE(NULLIF(btrim(v_row ->> 'row'), ''), (v_i + 2)::text);

    BEGIN
      v_fowl_id := NULLIF(btrim(v_row ->> 'fowl_id'), '')::bigint;
      IF v_fowl_id IS NULL THEN
        RAISE EXCEPTION 'Chicken record is required.';
      END IF;

      SELECT f.name, f.breed, f.gender
        INTO v_fowl_name, v_fowl_breed, v_fowl_gender
      FROM public.fowl f
      WHERE f.id = v_fowl_id
        AND f.user_id::text = v_uid::text;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Chicken record % was not found in your farm.', v_fowl_id;
      END IF;

      IF lower(btrim(COALESCE(v_fowl_gender, ''))) NOT IN ('rooster', 'cock', 'stag', 'male') THEN
        RAISE EXCEPTION 'Match records cannot reference a Hen; only Cock chickens can be matched ("%" is recorded as %).',
          v_fowl_name, COALESCE(NULLIF(btrim(v_fowl_gender), ''), 'Unknown');
      END IF;

      v_date := NULLIF(btrim(v_row ->> 'date'), '')::date;
      IF v_date IS NULL THEN
        RAISE EXCEPTION 'Match date is required.';
      END IF;
      IF v_date > CURRENT_DATE THEN
        RAISE EXCEPTION 'Match date cannot be in the future.';
      END IF;

      IF COALESCE(btrim(v_row ->> 'opponent'), '') = '' THEN
        RAISE EXCEPTION 'Opponent is required.';
      END IF;

      v_outcome := initcap(lower(btrim(COALESCE(v_row ->> 'outcome', ''))));
      IF v_outcome NOT IN ('Win', 'Loss', 'Draw') THEN
        RAISE EXCEPTION 'Outcome must be Win, Loss, or Draw.';
      END IF;

      v_cock_count := COALESCE(NULLIF(btrim(v_row ->> 'cock_count'), '')::integer, 2);
      IF v_cock_count < 1 OR v_cock_count > 99 THEN
        RAISE EXCEPTION 'Number of cocks must be between 1 and 99.';
      END IF;

      v_age_category := COALESCE(NULLIF(btrim(v_row ->> 'age_category'), ''), 'Cock');
      IF v_age_category NOT IN ('Cock', 'Stag', 'Open') THEN
        RAISE EXCEPTION 'Chicken Class must be Cock, Stag, or Open.';
      END IF;

      v_derby_number := COALESCE(NULLIF(btrim(v_row ->> 'derby_match_number'), '')::integer, 1);
      IF v_derby_number < 1 OR v_derby_number > 99 THEN
        RAISE EXCEPTION 'Derby Match Number must be between 1 and 99.';
      END IF;

      INSERT INTO public.match (
        user_id,
        fowl_id,
        date,
        entry_name,
        breed,
        opponent,
        opponent_breed,
        opponent_bloodline,
        opponent_birthdate,
        location,
        type,
        derby_match_number,
        outcome,
        status,
        post_fight_condition,
        side,
        notes,
        cock_count,
        age_category,
        event_type
      ) VALUES (
        v_uid::text,
        v_fowl_id,
        v_date,
        v_fowl_name,
        COALESCE(NULLIF(btrim(v_fowl_breed), ''), 'Unknown'),
        btrim(v_row ->> 'opponent'),
        COALESCE(v_row ->> 'opponent_breed', ''),
        NULLIF(v_row ->> 'opponent_bloodline', ''),
        NULLIF(v_row ->> 'opponent_birthdate', ''),
        COALESCE(v_row ->> 'location', ''),
        COALESCE(NULLIF(btrim(v_row ->> 'type'), ''), 'Main Event'),
        v_derby_number,
        v_outcome,
        'Verified',
        COALESCE(NULLIF(btrim(v_row ->> 'post_fight_condition'), ''), 'Fit / Recovered'),
        NULLIF(v_row ->> 'side', ''),
        NULLIF(v_row ->> 'notes', ''),
        v_cock_count,
        v_age_category,
        COALESCE(NULLIF(btrim(v_row ->> 'event_type'), ''), 'Derby')
      )
      RETURNING id INTO v_new_id;

      v_ids := array_append(v_ids, v_new_id);
    EXCEPTION
      WHEN others THEN
        RAISE EXCEPTION 'Row %: %', v_row_label, SQLERRM;
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'inserted', COALESCE(array_length(v_ids, 1), 0),
    'ids', to_jsonb(v_ids)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.import_bulk_fowls(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.import_bulk_fowls(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.import_bulk_fowls(jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.import_bulk_matches(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.import_bulk_matches(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.import_bulk_matches(jsonb) TO service_role;
