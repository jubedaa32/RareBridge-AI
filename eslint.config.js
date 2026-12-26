export default [{
  files: ['js/**/*.js', 'tests/**/*.js'],
  languageOptions: { ecmaVersion: 2023, sourceType: 'module' },
  rules: { 'no-var': 'error', 'prefer-const': 'error', 'no-unused-vars': 'error', 'prefer-arrow-callback': 'error', 'object-shorthand': 'error', 'prefer-template': 'error', eqeqeq: 'error' }
}];
