import re

CANONICAL_SKILLS = {
    'py': 'Python',
    'python': 'Python',
    'python3': 'Python',
    'js': 'JavaScript',
    'javascript': 'JavaScript',
    'ecmascript': 'JavaScript',
    'ts': 'TypeScript',
    'typescript': 'TypeScript',
    'react': 'React',
    'reactjs': 'React',
    'react.js': 'React',
    'nextjs': 'Next.js',
    'next.js': 'Next.js',
    'vue': 'Vue.js',
    'vuejs': 'Vue.js',
    'node': 'Node.js',
    'nodejs': 'Node.js',
    'node.js': 'Node.js',
    'django': 'Django',
    'drf': 'Django REST Framework',
    'django rest framework': 'Django REST Framework',
    'djangorestframework': 'Django REST Framework',
    'fastapi': 'FastAPI',
    'flask': 'Flask',
    'postgres': 'PostgreSQL',
    'postgresql': 'PostgreSQL',
    'mysql': 'MySQL',
    'sqlite': 'SQLite',
    'sql': 'SQL',
    'nosql': 'NoSQL',
    'mongodb': 'MongoDB',
    'mongo': 'MongoDB',
    'redis': 'Redis',
    'docker': 'Docker',
    'k8s': 'Kubernetes',
    'kubernetes': 'Kubernetes',
    'aws': 'AWS',
    'amazon web services': 'AWS',
    'gcp': 'GCP',
    'google cloud': 'GCP',
    'azure': 'Azure',
    'git': 'Git',
    'github': 'GitHub',
    'cicd': 'CI/CD',
    'ci/cd': 'CI/CD',
    'tailwind': 'Tailwind CSS',
    'tailwindcss': 'Tailwind CSS',
    'html': 'HTML',
    'html5': 'HTML',
    'css': 'CSS',
    'css3': 'CSS',
    'rest': 'REST APIs',
    'rest api': 'REST APIs',
    'rest apis': 'REST APIs',
    'restful apis': 'REST APIs',
    'graphql': 'GraphQL',
    'pytest': 'pytest',
    'vitest': 'Vitest',
    'jwt': 'JWT',
    'oauth': 'OAuth',
    'oauth2': 'OAuth',
    'linux': 'Linux',
}


def normalize_skill_key(skill):
    """Normalize a skill string into a canonical lookup key."""
    if not isinstance(skill, str):
        return ''
    cleaned = re.sub(r'\s+', ' ', skill.strip().lower())
    if cleaned in CANONICAL_SKILLS:
        return CANONICAL_SKILLS[cleaned].lower()
    compact = re.sub(r'[\s._-]+', '', cleaned)
    if compact in CANONICAL_SKILLS:
        return CANONICAL_SKILLS[compact].lower()
    return cleaned


def canonicalize_skill(skill):
    """Return (canonical_key, display_label) for a skill string."""
    if not isinstance(skill, str):
        return '', ''
    trimmed = re.sub(r'\s+', ' ', skill.strip())
    if not trimmed:
        return '', ''
    lowered = trimmed.lower()
    if lowered in CANONICAL_SKILLS:
        display = CANONICAL_SKILLS[lowered]
        return display.lower(), display
    compact = re.sub(r'[\s._-]+', '', lowered)
    if compact in CANONICAL_SKILLS:
        display = CANONICAL_SKILLS[compact]
        return display.lower(), display
    return lowered, trimmed
