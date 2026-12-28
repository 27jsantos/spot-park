import { createClient } from '@supabase/supabase-js'

const supabaseUrl = 'https://ppywqlxnjiiufxjhxjah.supabase.co'
const supabaseKey = 'sb_publishable_D4__WFiswA7TXWNnv_ZYvg_Qn86bbxF'

// Read these before the client starts, because it clears the address bar.
// A password reset email opens the site with "type=recovery"; a used or old link has "error_code".
const startHash = window.location.hash
export const cameFromReset = startHash.includes('type=recovery')
export const badEmailLink = startHash.includes('error_code=')

export const supabase = createClient(supabaseUrl, supabaseKey)
