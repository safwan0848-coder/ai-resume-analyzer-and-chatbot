import re
import unicodedata

from .normalizer import CANONICAL_SKILLS

EXACT_QUOTE = 'EXACT_QUOTE'
PARAPHRASED = 'PARAPHRASED'
UNVERIFIED = 'UNVERIFIED'

_STOPWORDS = frozenset(
    {
        'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your',
        'have', 'has', 'had', 'was', 'were', 'are', 'but', 'not', 'you',
        'candidate', 'resume', 'experience', 'using',
    }
)


def normalize_for_grounding(text):
    """Normalize Unicode and collapse whitespace for source-text comparison."""
    if not isinstance(text, str):
        return ''
    normalized = unicodedata.normalize('NFKC', text)
    return re.sub(r'\s+', ' ', normalized).strip().lower()


def _content_tokens(text):
    norm = normalize_for_grounding(text)
    raw_tokens = re.findall(r'[a-z0-9+#.]{3,}', norm)
    tokens = set()
    for tok in raw_tokens:
        if tok in _STOPWORDS:
            continue
        tokens.add(tok)
        if tok in CANONICAL_SKILLS:
            for part in CANONICAL_SKILLS[tok].lower().split():
                if len(part) >= 3:
                    tokens.add(part)
    return tokens


def classify_evidence_quote(quote, source_text):
    """
    Classify an evidence string against extracted source text:
    - EXACT_QUOTE: normalized quote (>= 6 chars) appears verbatim in source.
    - PARAPHRASED: not verbatim, but >= 2 content tokens and >= 40% of quote tokens
      appear in source text (including canonical skill aliases).
    - UNVERIFIED: insufficient overlap with source text.
    """
    norm_quote = normalize_for_grounding(quote)
    norm_source = normalize_for_grounding(source_text)

    if not norm_quote or not norm_source:
        return UNVERIFIED

    if len(norm_quote) >= 6 and norm_quote in norm_source:
        return EXACT_QUOTE

    quote_tokens = _content_tokens(norm_quote)
    source_tokens = _content_tokens(norm_source)
    if not quote_tokens or not source_tokens:
        return UNVERIFIED

    overlap = quote_tokens & source_tokens
    overlap_ratio = len(overlap) / len(quote_tokens)
    if len(overlap) >= 2 and overlap_ratio >= 0.4:
        return PARAPHRASED

    return UNVERIFIED


def ground_ai_feedback(ai_feedback, extracted_resume_text):
    """
    Annotate AI evidence items with grounding status against extracted resume text.
    Never rejects an otherwise valid analysis if an individual quote is unverified.
    """
    grounded_evidence = []
    for item in ai_feedback.get('evidence') or []:
        if not isinstance(item, dict):
            continue
        resume_quote = item.get('resume_evidence', '')
        status = classify_evidence_quote(resume_quote, extracted_resume_text)
        grounded_evidence.append(
            {
                **item,
                'verification_status': status,
                'verified': status in {EXACT_QUOTE, PARAPHRASED},
            }
        )

    return {
        **ai_feedback,
        'evidence': grounded_evidence,
    }
