import { describe, expect, it } from 'vitest';

import { normalizeSkill, normalizeSkills } from '@/server/domain/skill-normalizer';

describe('normalizeSkill', () => {
  it('maps known aliases to their canonical form', () => {
    expect(normalizeSkill('aws')).toBe('AWS');
    expect(normalizeSkill('amazon web services')).toBe('AWS');
    expect(normalizeSkill('reactjs')).toBe('React');
    expect(normalizeSkill('react.js')).toBe('React');
    expect(normalizeSkill('postgres')).toBe('PostgreSQL');
    expect(normalizeSkill('nodejs')).toBe('Node.js');
    expect(normalizeSkill('k8s')).toBe('Kubernetes');
    expect(normalizeSkill('gcp')).toBe('GCP');
    expect(normalizeSkill('ts')).toBe('TypeScript');
    expect(normalizeSkill('js')).toBe('JavaScript');
    expect(normalizeSkill('golang')).toBe('Go');
    expect(normalizeSkill('tf')).toBe('Terraform');
    expect(normalizeSkill('cicd')).toBe('CI/CD');
    expect(normalizeSkill('gql')).toBe('GraphQL');
    expect(normalizeSkill('restful')).toBe('REST APIs');
    expect(normalizeSkill('apache kafka')).toBe('Kafka');
    expect(normalizeSkill('rabbitmq')).toBe('RabbitMQ');
    expect(normalizeSkill('s3')).toBe('AWS S3');
    expect(normalizeSkill('ml')).toBe('Machine Learning');
    expect(normalizeSkill('artificial intelligence')).toBe('AI');
  });

  it('is case-insensitive and trims surrounding whitespace', () => {
    expect(normalizeSkill('  AWS  ')).toBe('AWS');
    expect(normalizeSkill('Aws')).toBe('AWS');
    expect(normalizeSkill('  ReAcT.Js ')).toBe('React');
  });

  it('passes unknown skills through with whitespace trimmed', () => {
    expect(normalizeSkill('Solidity')).toBe('Solidity');
    expect(normalizeSkill('  vue  ')).toBe('vue');
    expect(normalizeSkill('WebAssembly')).toBe('WebAssembly');
  });
});

describe('normalizeSkills', () => {
  it('normalizes each entry while preserving order and length', () => {
    expect(normalizeSkills(['aws', 'react', 'Solidity', 'k8s'])).toEqual([
      'AWS',
      'React',
      'Solidity',
      'Kubernetes',
    ]);
  });

  it('returns an empty array unchanged', () => {
    expect(normalizeSkills([])).toEqual([]);
  });
});
