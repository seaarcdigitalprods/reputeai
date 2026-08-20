/**
 * Canonical skill names plus the aliases that map to them.
 *
 * Keys are matched case-insensitively against the trimmed input. Anything
 * not found here is returned with surrounding whitespace trimmed only, so
 * novel skills pass through unchanged.
 */
const SKILL_ALIASES: Record<string, string> = {
  aws: 'AWS',
  'amazon web services': 'AWS',
  'amazon aws': 'AWS',
  react: 'React',
  reactjs: 'React',
  'react.js': 'React',
  postgres: 'PostgreSQL',
  postgresql: 'PostgreSQL',
  node: 'Node.js',
  nodejs: 'Node.js',
  'node.js': 'Node.js',
  k8s: 'Kubernetes',
  kubernetes: 'Kubernetes',
  gcp: 'GCP',
  'google cloud': 'GCP',
  'google cloud platform': 'GCP',
  azure: 'Azure',
  'microsoft azure': 'Azure',
  typescript: 'TypeScript',
  ts: 'TypeScript',
  javascript: 'JavaScript',
  js: 'JavaScript',
  python: 'Python',
  py: 'Python',
  golang: 'Go',
  go: 'Go',
  rust: 'Rust',
  terraform: 'Terraform',
  tf: 'Terraform',
  'ci/cd': 'CI/CD',
  cicd: 'CI/CD',
  docker: 'Docker',
  graphql: 'GraphQL',
  gql: 'GraphQL',
  rest: 'REST APIs',
  'rest api': 'REST APIs',
  restful: 'REST APIs',
  grpc: 'gRPC',
  redis: 'Redis',
  elasticsearch: 'Elasticsearch',
  kafka: 'Kafka',
  'apache kafka': 'Kafka',
  rabbitmq: 'RabbitMQ',
  sqs: 'AWS SQS',
  sns: 'AWS SNS',
  dynamodb: 'DynamoDB',
  lambda: 'AWS Lambda',
  ecs: 'AWS ECS',
  ec2: 'AWS EC2',
  s3: 'AWS S3',
  rds: 'AWS RDS',
  ml: 'Machine Learning',
  'machine learning': 'Machine Learning',
  ai: 'AI',
  'artificial intelligence': 'AI',
  nlp: 'NLP',
};

/**
 * Normalize a single raw skill string to its canonical form.
 *
 * Matching is case-insensitive and whitespace-trimmed. Unknown skills are
 * returned with whitespace trimmed but otherwise unchanged.
 */
export function normalizeSkill(raw: string): string {
  const key = raw.trim().toLowerCase();
  return SKILL_ALIASES[key] ?? raw.trim();
}

/**
 * Normalize a list of skills, preserving order and length.
 */
export function normalizeSkills(skills: string[]): string[] {
  return skills.map(normalizeSkill);
}
