import ts from 'typescript-eslint'
export default [...ts.configs.recommended,{ignores:['**/dist/**']},{rules:{'@typescript-eslint/no-explicit-any':'off'}}]
