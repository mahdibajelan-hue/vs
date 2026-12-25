// Personality & Behavioral Assessment Engine — Gemini AI Analysis, mirroring comp-gemini-analysis's
// pattern exactly (same JWT-forwarding, same structured-schema, same "AI is an assistant, never the
// final decision maker" framing).
//
// The Supabase client is created with the CALLING USER's own JWT (forwarded from the Authorization
// header), not a service-role key — so this function only ever sees data that user's own RLS grants
// already expose (personality_can_access_assessment). Unlike the candidate-facing UI, the caller
// here is always a staff member with legitimate access to the full question/response content
// (dimension_id, trait_id, per-option dimension_key/score) — there is no "public projection"
// restriction to apply server-side, since RLS already scopes it correctly.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { GoogleGenAI } from 'npm:@google/genai@1'
import { aiFor, LIMITS, limitOf, loose } from './ai.ts'
import { meter } from './usage.ts'

meter('personality-gemini-analysis')

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } })
}

function fail(status: number, message: string, err?: unknown) {
  console.error(`personality-gemini-analysis: ${message}`, err ?? '')
  return json({ error: message }, status)
}

// Gemini returns 503 UNAVAILABLE ("model is currently experiencing high demand") in short bursts,
// not as a permanent outage — a single unretried attempt turns those bursts into a hard user-facing
// failure. Retries only the transient, load-related codes; a genuine 404/400 (bad model name, bad
// request) still fails immediately since retrying those would only waste the same 7s every time.
async function withGeminiRetry<T>(fn: () => Promise<T>, maxAttempts = 4): Promise<T> {
  let lastErr: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn()
    } catch (err) {
      lastErr = err
      const message = err instanceof Error ? err.message : String(err)
      const retriable = /"code"\s*:\s*(503|429)|UNAVAILABLE|RESOURCE_EXHAUSTED/i.test(message)
      if (!retriable || attempt === maxAttempts) throw err
      await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** (attempt - 1)))
    }
  }
  throw lastErr
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    executive_summary: { type: 'STRING' },
    response_validity_interpretation: { type: 'STRING' },
    role_fit_narrative: { type: 'STRING' },
    trait_analysis: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          trait_key: { type: 'STRING' },
          score: { type: 'NUMBER' },
          range_label: { type: 'STRING' },
          analysis: { type: 'STRING' },
        },
        required: ['trait_key', 'score', 'range_label', 'analysis'],
      },
    },
    behavioral_analysis: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          dimension_key: { type: 'STRING' },
          score: { type: 'NUMBER' },
          analysis: { type: 'STRING' },
          evidence: { type: 'ARRAY', items: { type: 'STRING' } },
        },
        required: ['dimension_key', 'score', 'analysis', 'evidence'],
      },
    },
    observed_patterns: { type: 'ARRAY', items: { type: 'STRING' } },
    strength_patterns: { type: 'ARRAY', items: { type: 'STRING' } },
    watchpoints: { type: 'ARRAY', items: { type: 'STRING' } },
    development_areas: { type: 'ARRAY', items: { type: 'STRING' } },
    follow_up_questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          question: { type: 'STRING' },
          purpose: { type: 'STRING' },
          competency: { type: 'STRING' },
          dimension_key: { type: 'STRING' },
          evidence_to_look_for: { type: 'STRING' },
          positive_indicators: { type: 'ARRAY', items: { type: 'STRING' } },
          risk_indicators: { type: 'ARRAY', items: { type: 'STRING' } },
        },
        required: ['question', 'purpose', 'competency', 'dimension_key', 'evidence_to_look_for', 'positive_indicators', 'risk_indicators'],
      },
    },
    training_recommendations: { type: 'ARRAY', items: { type: 'STRING' } },
    career_development_paths: { type: 'ARRAY', items: { type: 'STRING' } },
    evidence: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          source_type: { type: 'STRING', enum: ['QUESTION', 'SJT', 'JUDGE_COMMENT', 'EXPERIENCE'] },
          source_id: { type: 'STRING' },
          dimension_key: { type: 'STRING' },
          note: { type: 'STRING' },
        },
        required: ['source_type', 'source_id', 'dimension_key', 'note'],
      },
    },
    confidence: { type: 'STRING', enum: ['low', 'medium', 'high'] },
  },
  required: [
    'executive_summary',
    'response_validity_interpretation',
    'role_fit_narrative',
    'trait_analysis',
    'behavioral_analysis',
    'observed_patterns',
    'strength_patterns',
    'watchpoints',
    'development_areas',
    'follow_up_questions',
    'training_recommendations',
    'career_development_paths',
    'evidence',
    'confidence',
  ],
}

const SYSTEM_INSTRUCTION = `تو یک دستیار تحلیل ارزیابی شخصیت و رفتار حرفه‌ای برای استخدام در پروژه‌های EPC نفت و گاز هستی.
قوانین سخت‌گیرانه‌ای که باید رعایت کنی:
1. فقط از داده‌های واقعی ارائه‌شده (امتیازهای محاسبه‌شده ویژگی‌ها/ابعاد رفتاری، الگوهای محاسبه‌شده، نتیجه اعتبارسنجی پاسخ، و پاسخ‌های خام متقاضی) استفاده کن — هرگز اطلاعاتی که در داده‌ها نیست را اختراع نکن.
2. هرگز نتیجه‌گیری قطعی درباره استخدام یا رد متقاضی نده — این ابزار صرفاً دستیار تحلیلی است، تصمیم نهایی همیشه با تیم استخدام است.
3. هرگز شخصیت متقاضی را «برچسب‌گذاری تشخیصی» نکن (مثل نام بردن از اختلالات روانی) — فقط از زبان رفتاری-حرفه‌ای استفاده کن.
4. اگر نتیجه اعتبارسنجی پاسخ نشان‌دهنده پاسخ یکنواخت (straight-lining) یا پاسخ‌های ناقص بود، این موضوع را صریحاً در response_validity_interpretation ذکر کن و تفسیر امتیازها را با احتیاط بیشتری بیان کن.
5. هر تحلیل رفتاری باید در صورت امکان به یک مدرک مشخص (evidence) با شناسه سؤال یا بعد مرتبط باشد.
6. برای هر بعد رفتاری که امتیاز پایینی دارد یا برای شغل مورد نظر حیاتی (critical) است، یک سؤال پیگیری دقیق برای مصاحبه ساختاریافته پیشنهاد بده که شواهد رفتاری واقعی (نه فرضی) را بررسی کند.
7. خروجی را کاملاً به فارسی و دقیقاً مطابق ساختار JSON درخواستی بنویس.
8. اگر برای یک ویژگی یا بعد رفتاری شواهد کافی (coverage) وجود نداشت، در تحلیل آن صراحتاً بنویس «شواهد کافی برای این حوزه ثبت نشده است».
9. role_fit_narrative باید یک تحلیل جامع و منسجم (۳ تا ۶ جمله) درباره ارتباط متقاضی با ویژگی‌های رفتاری مورد نیاز شغل «role_alignment.job_role» باشد — دقیقاً بر اساس اعداد داده‌شده در role_alignment (overall_alignment_percent و ردیف‌های rows) بنویس، هرگز عدد یا درصد جدیدی حدس نزن یا با آنچه داده شده مغایرت نداشته باش. اگر role_alignment.has_job_profile برابر false بود، صراحتاً بنویس که نیم‌رخ رفتاری شغلی هنوز برای این شغل تعریف نشده و امکان تحلیل تطابق وجود ندارد. اگر critical_gap_count بزرگ‌تر از صفر بود، حتماً مشخص کن دقیقاً کدام بعد(های) حیاتی برآورده نشده‌اند و چرا این موضوع برای این شغل اهمیت دارد.`

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })

  try {
    const { personalityAssessmentId } = await req.json()
    if (!personalityAssessmentId) return fail(400, 'personalityAssessmentId الزامی است.')

    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return fail(401, 'احراز هویت لازم است.')

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    })

    // the limits of the models are counted for the person who asks
    const { data: who } = await supabase.auth.getUser()
    if (!who.user) return fail(401, 'احراز هویت لازم است.')
    const geminiKey = Deno.env.get('GEMINI_API_KEY') ?? '', ai = await aiFor('competency', who.user.id)
    if (ai.state === 'off' || (ai.state === 'none' && !geminiKey)) return fail(500, 'تحلیل خودکار روی این سامانه فعال نیست؛ به مدیر سامانه خبر دهید.')

    const { data: assessment, error: assessmentError } = await supabase
      .from('personality_assessments')
      .select('*')
      .eq('id', personalityAssessmentId)
      .single()
    if (assessmentError || !assessment) return fail(404, 'ارزیابی یافت نشد یا دسترسی مجاز نیست.', assessmentError)

    if (!['FINGERPRINT', 'AI_ANALYSIS', 'FINAL_REVIEW', 'LOCKED', 'ARCHIVED'].includes(assessment.status)) {
      return fail(400, 'ابتدا باید ارزیابی توسط متقاضی تکمیل و امتیازدهی شده باشد.')
    }

    const [{ data: dimensionScores, error: scoresError }, { data: validity, error: validityError }, { data: responses, error: responsesError }] =
      await Promise.all([
        supabase
          .from('personality_dimension_scores')
          .select('score_kind, normalized_score, coverage_count, confidence, trait_id, dimension_id, personality_traits(key, label_fa), personality_behavioral_dimensions(key, label_fa)')
          .eq('personality_assessment_id', personalityAssessmentId),
        supabase.from('personality_validity_results').select('*').eq('personality_assessment_id', personalityAssessmentId).maybeSingle(),
        supabase
          .from('personality_responses')
          .select('question_id, response_value, personality_questions(question_text, question_type, options, trait_id, dimension_id)')
          .eq('personality_assessment_id', personalityAssessmentId),
      ])
    if (scoresError) return fail(500, `بارگذاری امتیازها ناموفق بود: ${scoresError.message}`, scoresError)
    if (validityError) return fail(500, `بارگذاری نتیجه اعتبارسنجی ناموفق بود: ${validityError.message}`, validityError)
    if (responsesError) return fail(500, `بارگذاری پاسخ‌ها ناموفق بود: ${responsesError.message}`, responsesError)

    if (!dimensionScores || dimensionScores.length === 0) {
      return fail(400, 'هنوز امتیازی برای این ارزیابی محاسبه نشده است.')
    }

    let requirements: { dimension_id: string; weight: number; min_threshold: number | null; is_critical: boolean }[] = []
    if (assessment.job_profile_id) {
      const { data } = await supabase
        .from('personality_job_behavioral_requirements')
        .select('dimension_id, weight, min_threshold, is_critical')
        .eq('profile_id', assessment.job_profile_id)
      requirements = data ?? []
    }

    type ScoreRow = {
      score_kind: string
      normalized_score: number | null
      coverage_count: number
      confidence: string
      trait_id: string | null
      dimension_id: string | null
      personality_traits: { key: string; label_fa: string } | null
      personality_behavioral_dimensions: { key: string; label_fa: string } | null
    }

    const traitAnalysisInput = (dimensionScores as ScoreRow[])
      .filter((s) => s.score_kind === 'TRAIT')
      .map((s) => ({
        trait_key: s.personality_traits?.key ?? s.trait_id,
        trait_label_fa: s.personality_traits?.label_fa ?? null,
        normalized_score: s.normalized_score,
        coverage_count: s.coverage_count,
        confidence: s.confidence,
      }))

    const dimensionAnalysisInput = (dimensionScores as ScoreRow[])
      .filter((s) => s.score_kind === 'BEHAVIORAL_DIMENSION')
      .map((s) => {
        const req = requirements.find((r) => r.dimension_id === s.dimension_id)
        return {
          dimension_key: s.personality_behavioral_dimensions?.key ?? s.dimension_id,
          dimension_label_fa: s.personality_behavioral_dimensions?.label_fa ?? null,
          normalized_score: s.normalized_score,
          coverage_count: s.coverage_count,
          confidence: s.confidence,
          is_critical_for_role: req?.is_critical ?? false,
          min_threshold_for_role: req?.min_threshold ?? null,
        }
      })

    type ResponseRow = {
      question_id: string
      response_value: { selected?: number | string; selected_option?: string }
      personality_questions: {
        question_text: string
        question_type: string
        options: { key: string; label_fa: string; dimension_key?: string; score?: number }[] | null
        trait_id: string | null
        dimension_id: string | null
      } | null
    }

    const responseEvidence = (responses as ResponseRow[] | null ?? []).map((r) => {
      const q = r.personality_questions
      const chosenOption = q?.options?.find((o) => o.key === r.response_value?.selected_option)
      return {
        question_id: r.question_id,
        question_type: q?.question_type,
        question_text: q?.question_text,
        selected_value: r.response_value?.selected ?? null,
        chosen_option_label: chosenOption?.label_fa ?? null,
        chosen_option_dimension_key: chosenOption?.dimension_key ?? null,
      }
    })

    // Deterministic role-fit rows — intentionally the SAME computation as the frontend's
    // src/modules/personality/lib/roleAlignment.ts (duplicated here rather than shared, since this
    // Edge Function deploys as a single standalone file with no access to the Vite app's src tree).
    // Passed to Gemini so role_fit_narrative below is always grounded in these exact numbers — the
    // UI's Role Alignment card and this narrative can never disagree with each other.
    function rowFitScore(score: number | null, minThreshold: number | null, preferredMin: number | null, preferredMax: number | null): number | null {
      if (score == null) return null
      if (minThreshold == null && preferredMin == null && preferredMax == null) return score
      if (minThreshold != null && score < minThreshold) return Math.max(0, (score / minThreshold) * 60)
      if (preferredMin != null && score < preferredMin) {
        const floor = minThreshold ?? 0
        const span = Math.max(1, preferredMin - floor)
        return 60 + Math.min(40, ((score - floor) / span) * 40)
      }
      if (preferredMax != null && score > preferredMax) return Math.max(50, 100 - (score - preferredMax))
      return 100
    }
    function rowStatus(score: number | null, minThreshold: number | null, preferredMin: number | null, preferredMax: number | null, isCritical: boolean) {
      if (score == null) return 'NO_DATA'
      if (minThreshold != null && score < minThreshold) return 'BELOW_MIN'
      if (preferredMin != null && score < preferredMin) return 'BELOW_PREFERRED'
      if (preferredMax != null && score > preferredMax) return 'ABOVE_PREFERRED'
      return isCritical ? 'MEETS_CRITICAL' : 'MEETS'
    }
    const roleAlignmentRows = requirements.map((req) => {
      const scoreRow = (dimensionScores as ScoreRow[]).find((s) => s.score_kind === 'BEHAVIORAL_DIMENSION' && s.dimension_id === req.dimension_id)
      const score = scoreRow?.normalized_score ?? null
      return {
        dimension_key: scoreRow?.personality_behavioral_dimensions?.key ?? req.dimension_id,
        dimension_label_fa: scoreRow?.personality_behavioral_dimensions?.label_fa ?? null,
        is_critical: req.is_critical,
        weight: req.weight,
        score,
        min_threshold: req.min_threshold,
        preferred_min: req.preferred_min,
        preferred_max: req.preferred_max,
        status: rowStatus(score, req.min_threshold, req.preferred_min, req.preferred_max, req.is_critical),
      }
    })
    const alignmentCovered = roleAlignmentRows.filter((r) => r.score != null)
    const alignmentWeightedSum = alignmentCovered.reduce((sum, r) => sum + (rowFitScore(r.score, r.min_threshold, r.preferred_min, r.preferred_max) ?? 0) * r.weight, 0)
    const alignmentTotalWeight = alignmentCovered.reduce((sum, r) => sum + r.weight, 0)
    const overallAlignmentPercent = alignmentTotalWeight > 0 ? Math.round(alignmentWeightedSum / alignmentTotalWeight) : null
    const criticalGapCount = roleAlignmentRows.filter((r) => r.is_critical && (r.status === 'BELOW_MIN' || r.status === 'BELOW_PREFERRED')).length

    const promptPayload = {
      job_role: assessment.job_role,
      computed_patterns: assessment.computed_patterns,
      computed_watchpoints: assessment.computed_watchpoints,
      validity_result: validity
        ? {
            overall_status: validity.overall_status,
            straight_lining_flag: validity.straight_lining_flag,
            missing_response_count: validity.missing_response_count,
            completion_seconds: validity.completion_seconds,
          }
        : null,
      trait_scores: traitAnalysisInput,
      behavioral_dimension_scores: dimensionAnalysisInput,
      // The exact table the UI shows as "تطابق با الزامات رفتاری شغل" — role_fit_narrative must be
      // written strictly from these rows and this pre-computed percent, never a re-guessed number.
      role_alignment: {
        job_role: assessment.job_role,
        has_job_profile: requirements.length > 0,
        overall_alignment_percent: overallAlignmentPercent,
        critical_gap_count: criticalGapCount,
        rows: roleAlignmentRows,
      },
      response_evidence: responseEvidence,
    }

    // gemini-2.5-flash was retired ("no longer available to new users") — Google's own 404 error
    // named gemini-3.6-flash as the replacement (see comp-gemini-analysis's identical note), so this
    // function starts directly on the current model rather than repeating that discovery.
    let model = Deno.env.get('GEMINI_MODEL') || 'gemini-3.6-flash', response: { text?: string }
    const prompt = `داده‌های زیر مربوط به یک ارزیابی شخصیت و رفتاری واقعی است. طبق قوانین ارائه‌شده، آن را تحلیل کن:\n\n${JSON.stringify(promptPayload, null, 2)}`
    try {
      if (ai.state === 'own') {
        const r = await ai.text('strong', `${SYSTEM_INSTRUCTION}\n\nThe JSON object must follow this schema exactly:\n${JSON.stringify(RESPONSE_SCHEMA)}`, prompt, { ms: 140_000, think: true })
        model = r.model; response = { text: JSON.stringify(loose(r.text)) }
      } else {
      const google = new GoogleGenAI({ apiKey: geminiKey, ...(Deno.env.get('GEMINI_BASE_URL') ? { httpOptions: { baseUrl: Deno.env.get('GEMINI_BASE_URL') } } : {}) })
      response = await withGeminiRetry(() =>
        google.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: RESPONSE_SCHEMA,
          },
        }),
      )
      }
    } catch (geminiErr) {
      return fail(502, LIMITS[limitOf(geminiErr) ?? ''] ?? 'تحلیل اکنون انجام نشد؛ کمی بعد دوباره امتحان کنید.', geminiErr)
    }

    const text = response.text
    if (!text) return fail(502, 'تحلیل پاسخی نداد؛ دوباره امتحان کنید.')

    let analysis: unknown
    try {
      analysis = JSON.parse(text)
    } catch (parseErr) {
      return fail(502, 'پاسخ تحلیل خوانده نشد؛ دوباره امتحان کنید.', { parseErr, text })
    }

    const confidence = typeof (analysis as { confidence?: unknown }).confidence === 'string' ? (analysis as { confidence: string }).confidence : null

    const { data: inserted, error: insertError } = await supabase
      .from('personality_ai_analysis')
      .insert({ personality_assessment_id: personalityAssessmentId, model, analysis, confidence })
      .select('*')
      .single()
    if (insertError) return fail(500, `ذخیره تحلیل ناموفق بود: ${insertError.message}`, insertError)

    await supabase.rpc('comp_log_audit', {
      p_action: 'PERSONALITY_AI_ANALYSIS_GENERATED',
      p_entity_type: 'personality_assessments',
      p_entity_id: personalityAssessmentId,
      p_previous: null,
      p_new: { model },
    })

    return json({ analysis: inserted })
  } catch (err) {
    return fail(500, err instanceof Error ? err.message : 'خطای غیرمنتظره', err)
  }
})
