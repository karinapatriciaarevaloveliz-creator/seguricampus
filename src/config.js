
import { createClient } from
    "https://esm.sh/@supabase/supabase-js@2";

// Reemplaza estos valores con los de TU proyecto.
const SUPABASE_URL = "https://bylwqjrkujtpqqxpjwgy.supabase.co/rest/v1/";

const SUPABASE_PUBLIC_KEY = "sb_publishable_X6a2Aesx_d1d21MTumuKyw_G134_C6p";

// Crear la conexión con Supabase.
export const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_PUBLIC_KEY
);
