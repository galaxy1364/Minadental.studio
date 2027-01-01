import runpy
from pathlib import Path
api=runpy.run_path(str(Path(__file__).with_name('md37-offline.py')))
pos=api['positions']
def node(txt,pkg=api['APP'],enabled='true',bounds='[20,20][40,50]'):
    return f'<node package="{pkg}" enabled="{enabled}" bounds="{bounds}" text="{txt}"/>'
def check(nodes,expected):
    assert pos('<hierarchy>'+nodes+'</hierarchy>',api['FOUND'])==expected
f=api['FOUND']
check(node(f),[(30,35)])
check(node(f.replace('ٔ','')),[(30,35)])
check(node(f,'other'),[])
check(node(f,enabled='false'),[])
check(node(f,bounds='[0,0][0,0]'),[])
check(node(api['EMPTY']),[])
check(node(api['SAVED']),[])
check(node(f)+node(f,bounds='[40,50][60,80]'),[(30,35),(50,65)])
print('8 synthetic UI XML checks passed. No Android emulator invoked.')
