import {afterEach,beforeEach,expect,test} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {App} from './App';
import {createMockComma,type MockComma} from './comma/mock';
import {sampleBrief,validateBrief} from './lib/brief';
let mock:MockComma;
beforeEach(()=>{mock=createMockComma();Object.defineProperty(globalThis,'comma',{value:mock,configurable:true})});
afterEach(()=>{cleanup();Reflect.deleteProperty(globalThis,'comma')});
const settle=(run:()=>void)=>act(async()=>{run()});
test('validates sample and rejects malformed dates, duplicate ids and invalid times',()=>{expect(validateBrief(sampleBrief()).schema_version).toBe(1);for(const patch of [{date:'2026-02-30'},{focus:[{...sampleBrief().focus[0],when:'bad'}]},{focus:[sampleBrief().focus[0],sampleBrief().focus[0]]}])expect(()=>validateBrief({...sampleBrief(),...patch})).toThrow()});
test('shows sample across sections and persists a reversible check-off separately',async()=>{
 await settle(()=>render(<App/>));expect(screen.getAllByText('Fictional preview').length).toBeGreaterThan(0);
 await settle(()=>fireEvent.click(screen.getByRole('checkbox',{name:/Mark Send Lena/})));
 expect([...mock.mock.stores.user.keys()][0]).toContain('checks/sample/');
 await settle(()=>fireEvent.click(screen.getByRole('button',{name:'Timeline'})));expect(screen.getByText(/135 min free/)).toBeTruthy();
 await settle(()=>fireEvent.click(screen.getByRole('button',{name:'Inbox & Notes'})));expect(screen.getByText('Lena Weber')).toBeTruthy();
 await settle(()=>fireEvent.click(screen.getByRole('button',{name:'Sources'})));expect(screen.getByText('Four sources. One clearer day.')).toBeTruthy();
});
