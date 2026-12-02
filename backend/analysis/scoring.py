from .normalizer import canonicalize_skill

COMPONENT_WEIGHTS = {
    'required_skills': 0.50,
    'preferred_skills': 0.15,
    'experience': 0.20,
    'education': 0.10,
    'projects': 0.05,
}

STATUS_MET = 'MET'
STATUS_PARTIAL = 'PARTIAL'
STATUS_NOT_MET = 'NOT_MET'
STATUS_UNKNOWN = 'UNKNOWN'


def _build_resume_skill_map(resume_profile):
    """
    Build a map of canonical_skill_key -> {label, evidence_level, evidence_text}.
    Distinguishes skills explicitly demonstrated in projects/experience from
    skills only mentioned in a skills list or summary.
    """
    skill_map = {}

    for item in resume_profile.get('mentioned_skills') or []:
        key, label = canonicalize_skill(item)
        if key and key not in skill_map:
            skill_map[key] = {
                'skill': label,
                'evidence_level': 'MENTIONED',
                'evidence': 'Listed in resume skills/summary without detailed project evidence.',
            }

    for entry in resume_profile.get('demonstrated_skills') or []:
        if isinstance(entry, dict):
            raw_skill = entry.get('skill', '')
            evidence = (entry.get('evidence') or '').strip()
        else:
            raw_skill = str(entry)
            evidence = ''
        key, label = canonicalize_skill(raw_skill)
        if key:
            skill_map[key] = {
                'skill': label,
                'evidence_level': 'DEMONSTRATED',
                'evidence': evidence or 'Demonstrated in resume experience or projects.',
            }

    return skill_map


def _evaluate_skill_group(target_skills, resume_skill_map, resume_has_identifiable_skills):
    """Compare a list of job skills against normalized resume skills."""
    deduped_targets = []
    seen = set()
    for raw in target_skills or []:
        key, label = canonicalize_skill(raw)
        if key and key not in seen:
            seen.add(key)
            deduped_targets.append((key, label))

    if not deduped_targets:
        return STATUS_UNKNOWN, None, [], []

    if not resume_has_identifiable_skills:
        return (
            STATUS_UNKNOWN,
            None,
            [],
            [{'skill': label, 'status': STATUS_UNKNOWN} for _, label in deduped_targets],
        )

    matched = []
    missing = []
    credit_sum = 0.0

    for key, label in deduped_targets:
        match = resume_skill_map.get(key)
        if match:
            credit = 1.0 if match['evidence_level'] == 'DEMONSTRATED' else 0.75
            credit_sum += credit
            matched.append(
                {
                    'skill': label,
                    'evidence_level': match['evidence_level'],
                    'evidence': match['evidence'],
                }
            )
        else:
            missing.append({'skill': label, 'status': STATUS_NOT_MET})

    ratio = credit_sum / len(deduped_targets)
    if ratio >= 0.85 and not missing:
        status = STATUS_MET
    elif ratio > 0:
        status = STATUS_PARTIAL
    else:
        status = STATUS_NOT_MET

    return status, round(ratio, 4), matched, missing


def _evaluate_experience(resume_profile, job_requirements):
    required_years = job_requirements.get('min_years_experience')
    resume_years = resume_profile.get('total_years_experience')

    if required_years is None or required_years <= 0:
        return STATUS_UNKNOWN, None, {
            'status': STATUS_UNKNOWN,
            'resume_years': resume_years,
            'required_years': None,
            'note': 'Job posting did not specify a numeric minimum years requirement.',
        }

    if resume_years is None:
        return STATUS_UNKNOWN, None, {
            'status': STATUS_UNKNOWN,
            'resume_years': None,
            'required_years': required_years,
            'note': 'Total years of experience could not be reliably identified from the resume.',
        }

    if resume_years >= required_years:
        return STATUS_MET, 1.0, {
            'status': STATUS_MET,
            'resume_years': resume_years,
            'required_years': required_years,
            'note': f'Resume reflects {resume_years} years against {required_years}+ years required.',
        }

    ratio = max(0.0, min(1.0, resume_years / required_years))
    status = STATUS_PARTIAL if ratio >= 0.5 else STATUS_NOT_MET
    return status, round(ratio, 4), {
        'status': status,
        'resume_years': resume_years,
        'required_years': required_years,
        'note': f'Resume reflects {resume_years} years against {required_years}+ years required.',
    }


def _evaluate_education(resume_profile, job_requirements):
    req_edu = [e.strip() for e in (job_requirements.get('education_requirements') or []) if e and e.strip()]
    res_edu = [e.strip() for e in (resume_profile.get('education') or []) if e and e.strip()]

    if not req_edu:
        return STATUS_UNKNOWN, None, {
            'status': STATUS_UNKNOWN,
            'resume_education': res_edu,
            'required_education': [],
            'note': 'Job posting did not specify formal education requirements.',
        }

    if not res_edu:
        return STATUS_UNKNOWN, None, {
            'status': STATUS_UNKNOWN,
            'resume_education': [],
            'required_education': req_edu,
            'note': 'Education details could not be reliably identified from the resume.',
        }

    req_tokens = {tok for item in req_edu for tok in item.lower().split() if len(tok) > 2}
    res_tokens = {tok for item in res_edu for tok in item.lower().split() if len(tok) > 2}
    overlap = req_tokens & res_tokens

    if len(overlap) >= 2 or any(r.lower() in ' '.join(res_edu).lower() for r in req_edu):
        return STATUS_MET, 1.0, {
            'status': STATUS_MET,
            'resume_education': res_edu,
            'required_education': req_edu,
            'note': 'Resume education aligns with stated job requirements.',
        }
    if overlap:
        return STATUS_PARTIAL, 0.5, {
            'status': STATUS_PARTIAL,
            'resume_education': res_edu,
            'required_education': req_edu,
            'note': 'Resume education partially overlaps with stated job requirements.',
        }
    return STATUS_NOT_MET, 0.0, {
        'status': STATUS_NOT_MET,
        'resume_education': res_edu,
        'required_education': req_edu,
        'note': 'Resume education does not directly match the stated requirement.',
    }


def _evaluate_projects(resume_profile, matched_required, total_required_count):
    projects = resume_profile.get('projects') or []
    experience = resume_profile.get('experience') or []

    if not projects and not experience:
        return STATUS_UNKNOWN, None

    if total_required_count == 0:
        return STATUS_UNKNOWN, None

    demonstrated_count = sum(
        1 for m in matched_required if m.get('evidence_level') == 'DEMONSTRATED'
    )
    ratio = demonstrated_count / total_required_count
    if ratio >= 0.7:
        return STATUS_MET, 1.0
    if demonstrated_count > 0:
        return STATUS_PARTIAL, round(ratio, 4)
    return STATUS_NOT_MET, 0.0


def compute_deterministic_match(resume_profile, job_requirements, job_skills=None):
    """
    Compute deterministic compatibility score and structured comparison.
    Components marked UNKNOWN are excluded from the denominator so candidates
    are never penalized for missing or unidentifiable data.
    """
    resume_skill_map = _build_resume_skill_map(resume_profile)
    resume_has_skills = bool(resume_skill_map)

    required_targets = list(job_requirements.get('required_skills') or [])
    if not required_targets and job_skills:
        required_targets = list(job_skills)
    preferred_targets = list(job_requirements.get('preferred_skills') or [])

    req_status, req_score, matched_req, missing_req = _evaluate_skill_group(
        required_targets, resume_skill_map, resume_has_skills
    )
    pref_status, pref_score, matched_pref, missing_pref = _evaluate_skill_group(
        preferred_targets, resume_skill_map, resume_has_skills
    )
    exp_status, exp_score, exp_detail = _evaluate_experience(
        resume_profile, job_requirements
    )
    edu_status, edu_score, edu_detail = _evaluate_education(
        resume_profile, job_requirements
    )
    proj_status, proj_score = _evaluate_projects(
        resume_profile,
        matched_req,
        len(matched_req) + len(missing_req),
    )

    components = {
        'required_skills': {'status': req_status, 'score': req_score, 'weight': COMPONENT_WEIGHTS['required_skills']},
        'preferred_skills': {'status': pref_status, 'score': pref_score, 'weight': COMPONENT_WEIGHTS['preferred_skills']},
        'experience': {'status': exp_status, 'score': exp_score, 'weight': COMPONENT_WEIGHTS['experience']},
        'education': {'status': edu_status, 'score': edu_score, 'weight': COMPONENT_WEIGHTS['education']},
        'projects': {'status': proj_status, 'score': proj_score, 'weight': COMPONENT_WEIGHTS['projects']},
    }

    applicable_weight = sum(
        comp['weight'] for comp in components.values() if comp['score'] is not None
    )
    if applicable_weight > 0:
        weighted_sum = sum(
            comp['weight'] * comp['score']
            for comp in components.values()
            if comp['score'] is not None
        )
        match_score = round((weighted_sum / applicable_weight) * 100, 1)
    else:
        match_score = None

    comparison_result = {
        'matched_skills': matched_req,
        'missing_required_skills': missing_req,
        'matched_preferred_skills': matched_pref,
        'missing_preferred_skills': missing_pref,
        'experience_alignment': exp_detail,
        'education_alignment': edu_detail,
        'certifications': resume_profile.get('certifications') or [],
        'projects': resume_profile.get('projects') or [],
    }

    return match_score, components, comparison_result
