import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Edit3,
  Save,
  Trash2,
  Plus,
  BookOpen,
  AlertTriangle,
  X,
  User,
  GraduationCap,
  Mail,
  Phone,
  CreditCard,
  Building2,
  Users,
  SlidersHorizontal,
  Search,
  UserPlus,
  MapPin,
  ChevronDown
} from 'lucide-react';
import Swal from '../../utils/swal';
import { supabase } from '../../lib/supabase';
import { useApp } from '../../context/AppContext';
import { escapeHtml } from '../../utils/formatters';
import EditorHorarioSemanal from './EditorHorarioSemanal';
import GestionCargaAcademica from './GestionCargaAcademica';
import GestionDocentes from './GestionDocentes';
import EditorConfiguracionBoletin from './EditorConfiguracionBoletin';
import BannerAdmin, { PestanasBanner } from './BannerAdmin';
import ModalesEntidadesAdmin from './modales/ModalesEntidadesAdmin';

const emptyCourse = { name: '', gradoId: '', section: '', salonId: '', directorId: '' };
const emptySalon = { name: '', building: '' };
const emptyGrado = { name: '', numericLevel: '' };
const emptySubject = { name: '', icon: 'BookOpen', color: 'purple' };
const emptyStudent = { name: '', documentNumber: '', studentCode: '', gradeId: '', guardianId: '', guardianName: '', status: 'active' };
const emptyUserFields = {
  fullName: '',
  email: '',
  documentNumber: '',
  phone: '',
  selectedSubjectIds: []
};

export default function GestionAdministrativa({ activeSection, onTabChange, onOpenGradingModal, onOpenEnrollment }) {
  const {
    salones,
    grados,
    grades,
    subjects,
    teachers,
    guardians,
    students,
    saveSalon,
    removeSalon,
    saveGrado,
    removeGrado,
    saveCourse,
    removeCourse,
    saveSubject,
    removeSubject,
    saveTeacherSubjects,
    saveStudent,
    removeStudent,
    saveProfile,
    removeProfile,
    loadData
  } = useApp();

  const [subject, setSubject] = useState(emptySubject);
  const [editing, setEditing] = useState(null);

  // Estados separados para creación superior vs edición en modal (Docentes y Acudientes)
  const [createFormData, setCreateFormData] = useState(emptyUserFields);
  const [editingUser, setEditingUser] = useState(null);
  const [editFormData, setEditFormData] = useState(emptyUserFields);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false);

  // Estados para edición de estudiantes en modal
  const [editingStudent, setEditingStudent] = useState(null);
  const [editStudentData, setEditStudentData] = useState(emptyStudent);
  const [isEditStudentModalOpen, setIsEditStudentModalOpen] = useState(false);
  const [isSubmittingStudentEdit, setIsSubmittingStudentEdit] = useState(false);

  // Estados para modales de Salones, Grados y Cursos (reemplazan los formularios inline)
  const [isSalonModalOpen, setIsSalonModalOpen] = useState(false);
  const [editingSalon, setEditingSalon] = useState(null);
  const [salonFormData, setSalonFormData] = useState(emptySalon);
  const [isSubmittingSalon, setIsSubmittingSalon] = useState(false);

  const [isGradoModalOpen, setIsGradoModalOpen] = useState(false);
  const [editingGrado, setEditingGrado] = useState(null);
  const [gradoFormData, setGradoFormData] = useState(emptyGrado);
  const [isSubmittingGrado, setIsSubmittingGrado] = useState(false);

  const [isCourseModalOpen, setIsCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState(null);
  const [courseFormData, setCourseFormData] = useState(emptyCourse);
  const [isSubmittingCourse, setIsSubmittingCourse] = useState(false);

  // Filtros de navegación jerárquica para Salones y Cursos
  const [selectedGradeFilter, setSelectedGradeFilter] = useState('all');
  const [selectedBuildingFilter, setSelectedBuildingFilter] = useState('all');

  // Pestañas y búsqueda para el Módulo Unificado de Familia
  const [familySubTab, setFamilySubTab] = useState(() => {
    if (activeSection === 'acudientes' || activeSection === 'guardians') return 'guardians';
    return 'students';
  });
  const [studentSearch, setStudentSearch] = useState('');
  const [guardianSearch, setGuardianSearch] = useState('');
  const [expandedGuardianIds, setExpandedGuardianIds] = useState(() => new Set());

  const toggleGuardianExpand = useCallback(guardianId => {
    setExpandedGuardianIds(prev => {
      const next = new Set(prev);
      if (next.has(guardianId)) {
        next.delete(guardianId);
      } else {
        next.add(guardianId);
      }
      return next;
    });
  }, []);

  // Estados para el modal interactivo de vinculación de estudiantes a acudientes
  const [linkingGuardian, setLinkingGuardian] = useState(null);
  const [linkStudentSearch, setLinkStudentSearch] = useState('');
  const [linkStudentFilter, setLinkStudentFilter] = useState('all'); // 'all' | 'unassigned' | 'linked'
  const [isLinkingStudent, setIsLinkingStudent] = useState(false);

  const [message, setMessage] = useState('');

  const isSalones = activeSection === 'salones' || activeSection === 'courses' || activeSection === 'grades';
  const isSubjects = activeSection === 'subjects' || activeSection === 'materias' || activeSection === 'plan-estudios';
  const isAcademicLoad =
    activeSection === 'carga-academica' ||
    activeSection === 'gestion-academica';
  const isTeachers =
    activeSection === 'docentes' ||
    activeSection === 'profesores' ||
    activeSection === 'teachers';
  const isSchedule = activeSection === 'schedule' || activeSection === 'horarios';
  const isReportCard = activeSection === 'boletines' || activeSection === 'periodos';
  const isFamily =
    activeSection === 'familia' ||
    activeSection === 'estudiantes' ||
    activeSection === 'students' ||
    activeSection === 'acudientes' ||
    activeSection === 'guardians';

  const [salonesSubTab, setSalonesSubTab] = useState(() => {
    if (activeSection === 'grades') return 'grades';
    if (activeSection === 'salones') return 'salones';
    return 'courses';
  });

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (activeSection === 'grades') setSalonesSubTab('grades');
    else if (activeSection === 'salones') setSalonesSubTab('salones');
    else if (activeSection === 'courses') setSalonesSubTab('courses');
    if (activeSection === 'acudientes' || activeSection === 'guardians') {
      setFamilySubTab('guardians');
    } else if (activeSection === 'estudiantes' || activeSection === 'students' || activeSection === 'familia') {
      setFamilySubTab('students');
    }
  }, [activeSection]);

  // Cursos filtrados por el selector de grados (Píldoras)
  const filteredCourses = useMemo(() => {
    if (selectedGradeFilter === 'all') return grades;
    return grades.filter(
      g => g.gradoId === selectedGradeFilter || g.grado_id === selectedGradeFilter
    );
  }, [grades, selectedGradeFilter]);

  // Bloques/Ubicaciones únicas extraídas de los salones
  const uniqueBuildings = useMemo(() => {
    const set = new Set();
    salones.forEach(s => {
      if (s.building && s.building.trim()) {
        set.add(s.building.trim());
      }
    });
    return Array.from(set);
  }, [salones]);

  // Salones filtrados por el selector de bloques (Píldoras)
  const filteredSalones = useMemo(() => {
    if (selectedBuildingFilter === 'all') return salones;
    if (selectedBuildingFilter === 'unassigned') {
      return salones.filter(s => !s.building || !s.building.trim());
    }
    return salones.filter(s => s.building && s.building.trim() === selectedBuildingFilter);
  }, [salones, selectedBuildingFilter]);

  // Estudiantes filtrados por búsqueda
  const filteredStudents = useMemo(() => {
    if (!studentSearch.trim()) return students;
    const q = studentSearch.toLowerCase();
    return students.filter(
      s =>
        s.name.toLowerCase().includes(q) ||
        (s.studentCode && s.studentCode.toLowerCase().includes(q)) ||
        (s.gradeName && s.gradeName.toLowerCase().includes(q)) ||
        (s.guardianName && s.guardianName.toLowerCase().includes(q))
    );
  }, [students, studentSearch]);

  // Acudientes filtrados por búsqueda
  const filteredGuardians = useMemo(() => {
    if (!guardianSearch.trim()) return guardians;
    const q = guardianSearch.toLowerCase();
    return guardians.filter(
      g =>
        (g.full_name && g.full_name.toLowerCase().includes(q)) ||
        (g.name && g.name.toLowerCase().includes(q)) ||
        (g.email && g.email.toLowerCase().includes(q)) ||
        (g.phone && g.phone.includes(q)) ||
        (g.documentNumber && g.documentNumber.includes(q)) ||
        (g.document_number && g.document_number.includes(q))
    );
  }, [guardians, guardianSearch]);

  // Vincular estudiante a un acudiente con reactividad inmediata
  const handleLinkStudentToGuardian = async (studentId, guardianId) => {
    try {
      const studentObj = students.find(s => s.id === studentId);
      const guardianObj = guardians.find(g => g.id === guardianId);

      const { error } = await supabase
        .from('estudiantes')
        .update({ guardian_id: guardianId })
        .eq('id', studentId);

      if (error) throw error;
      await loadData();

      Swal.fire({
        title: '¡Estudiante Vinculado!',
        text: `Se vinculó a "${studentObj?.name || 'el estudiante'}" con el acudiente ${guardianObj?.full_name || 'acudiente'}.`,
        icon: 'success',
        timer: 1900,
        showConfirmButton: false
      });
    } catch (err) {
      Swal.fire({
        title: 'Error al vincular',
        text: err.message || 'No se pudo vincular el estudiante.',
        icon: 'error'
      });
    }
  };

  // Desvincular estudiante de su acudiente
  const handleUnlinkStudent = async studentId => {
    const studentObj = students.find(s => s.id === studentId);
    const result = await Swal.fire({
      title: '¿Desvincular estudiante?',
      text: `¿Deseas desvincular a "${studentObj?.name || 'el estudiante'}" de este acudiente?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, desvincular',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#e11d48'
    });
    if (!result.isConfirmed) return;

    try {
      const { error } = await supabase
        .from('estudiantes')
        .update({ guardian_id: null })
        .eq('id', studentId);

      if (error) throw error;
      await loadData();

      Swal.fire({
        title: 'Vínculo Retirado',
        text: 'Se retiró la vinculación con el acudiente.',
        icon: 'success',
        timer: 1600,
        showConfirmButton: false
      });
    } catch (err) {
      Swal.fire({
        title: 'Error al desvincular',
        text: err.message || 'No se pudo retirar el vínculo.',
        icon: 'error'
      });
    }
  };

  // Filtrado y gestión del Modal Interactivo de Vinculación de Estudiantes a Acudientes
  const modalFilteredStudents = useMemo(() => {
    if (!linkingGuardian) return [];
    let list = students;

    if (linkStudentFilter === 'unassigned') {
      list = list.filter(s => !s.guardianId || s.guardianName === 'Sin acudiente');
    } else if (linkStudentFilter === 'linked') {
      list = list.filter(s => s.guardianId === linkingGuardian.id);
    }

    if (linkStudentSearch.trim()) {
      const q = linkStudentSearch.toLowerCase().trim();
      list = list.filter(
        s =>
          (s.name && s.name.toLowerCase().includes(q)) ||
          (s.documentNumber && s.documentNumber.toLowerCase().includes(q)) ||
          (s.document_number && s.document_number.toLowerCase().includes(q)) ||
          (s.studentCode && s.studentCode.toLowerCase().includes(q)) ||
          (s.gradeName && s.gradeName.toLowerCase().includes(q)) ||
          (s.guardianName && s.guardianName.toLowerCase().includes(q))
      );
    }

    return list;
  }, [students, linkingGuardian, linkStudentSearch, linkStudentFilter]);

  const modalCounts = useMemo(() => {
    if (!linkingGuardian) return { all: 0, unassigned: 0, linked: 0 };
    let unassigned = 0;
    let linked = 0;
    for (const s of students) {
      if (s.guardianId === linkingGuardian.id) linked++;
      else if (!s.guardianId || s.guardianName === 'Sin acudiente') unassigned++;
    }
    return { all: students.length, unassigned, linked };
  }, [students, linkingGuardian]);

  const handleOpenLinkStudentModal = guardian => {
    setLinkingGuardian(guardian);
    setLinkStudentSearch('');
    setLinkStudentFilter('all');
  };

  const handleCloseLinkStudentModal = useCallback(() => {
    if (isLinkingStudent) return;
    setLinkingGuardian(null);
    setLinkStudentSearch('');
    setLinkStudentFilter('all');
  }, [isLinkingStudent]);

  const handleConfirmLinkStudent = async studentObj => {
    if (!linkingGuardian || isLinkingStudent) return;

    if (
      studentObj.guardianId &&
      studentObj.guardianId !== linkingGuardian.id &&
      studentObj.guardianName &&
      studentObj.guardianName !== 'Sin acudiente'
    ) {
      const result = await Swal.fire({
        title: '¿Reasignar estudiante?',
        text: `"${studentObj.name}" actualmente tiene a "${studentObj.guardianName}" como acudiente. ¿Deseas vincularlo a ${linkingGuardian.name || linkingGuardian.full_name}?`,
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Sí, reasignar',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#9333ea',
        cancelButtonColor: '#64748b'
      });
      if (!result.isConfirmed) return;
    }

    setIsLinkingStudent(true);
    try {
      await handleLinkStudentToGuardian(studentObj.id, linkingGuardian.id);
      setExpandedGuardianIds(prev => {
        const next = new Set(prev);
        next.add(linkingGuardian.id);
        return next;
      });
    } finally {
      setIsLinkingStudent(false);
    }
  };

  const [editingSections, setEditingSections] = useState({
    structure: false,
    teachers: false,
    guardians: false,
    subjects: false,
    students: false,
    courses: false,
    salones: false,
    grades: false
  });

  const activeEditKey = isSalones
    ? salonesSubTab
    : isFamily
      ? familySubTab
      : isSubjects
        ? 'subjects'
        : activeSection;

  const isEditing = editingSections[activeEditKey] || false;
  const toggleEditing = () =>
    setEditingSections(current => ({ ...current, [activeEditKey]: !current[activeEditKey] }));

  // Resolución de acudiente vinculado en modal de edición de estudiante
  const linkedGuardianForStudentEdit = useMemo(() => {
    if (!editStudentData.guardianId && !editStudentData.guardianName) return null;
    return guardians.find(g => g.id === editStudentData.guardianId) ||
      guardians.find(g => g.full_name === editStudentData.guardianName) ||
      null;
  }, [guardians, editStudentData.guardianId, editStudentData.guardianName]);

  const guardianDisplayNameForStudentEdit = linkedGuardianForStudentEdit?.full_name ||
    (editStudentData.guardianName && editStudentData.guardianName !== 'Sin acudiente' ? editStudentData.guardianName : null);

  // Validación de unicidad de materia en tiempo real
  const isSubjectDuplicate = useMemo(() => {
    if (!subject.name?.trim()) return false;
    const normalized = subject.name.trim().toLowerCase();
    const editingId = editing?.type === 'subject' ? editing.id : null;
    return subjects.some(s => s.name.trim().toLowerCase() === normalized && s.id !== editingId);
  }, [subject.name, subjects, editing]);

  function formatErrorMessage(error) {
    if (!error) return 'Ocurrió un error inesperado.';
    const msg = typeof error === 'string' ? error : error.message || '';

    if (msg.includes('duplicate key') || msg.includes('unique constraint') || msg.includes('23505')) {
      if (msg.includes('document_number')) {
        return 'Usuario ya registrado (este número de documento ya existe en el sistema).';
      }
      if (msg.includes('student_code')) {
        return 'Código de estudiante ya registrado.';
      }
      if (msg.includes('email')) {
        return 'Este correo electrónico ya se encuentra registrado.';
      }
      if (msg.includes('section')) {
        return 'Ya existe este curso con la misma sección.';
      }
      if (msg.includes('salones')) {
        return 'Ya existe un salón con este nombre.';
      }
      if (msg.includes('asignaturas')) {
        return 'Ya existe una materia con este nombre.';
      }
      return 'Registro duplicado.';
    }

    if (msg.includes('violates foreign key constraint') || msg.includes('23503')) {
      return 'No se puede eliminar porque tiene datos vinculados (estudiantes, notas u horarios).';
    }

    return msg;
  }

  const run = async action => {
    setMessage('');
    try {
      await action();
      setMessage('Guardado correctamente.');
      return true;
    } catch (error) {
      setMessage(formatErrorMessage(error));
      return false;
    }
  };



  const handleSubjectSubmit = async event => {
    event.preventDefault();
    if (isSubjectDuplicate) {
      setMessage(`Ya existe una materia registrada con el nombre "${subject.name.trim()}".`);
      return;
    }
    const ok = await run(() =>
      saveSubject(
        { name: subject.name.trim() },
        editing?.type === 'subject' ? editing.id : null
      )
    );
    if (ok) {
      setSubject(emptySubject);
      setEditing(null);
    }
  };

  // Apertura del modal de edición sin tocar el formulario superior de creación
  const handleOpenEditUserModal = (item, role) => {
    const userRole = role || item.role || 'guardian';
    setEditingUser({
      id: item.id,
      role: userRole,
      originalName: item.name || item.full_name || ''
    });
    setEditFormData({
      fullName: item.name || item.full_name || '',
      email: item.email || '',
      documentNumber: item.documentNumber || item.document_number || '',
      phone: item.phone || '',
      selectedSubjectIds: item.subjectIds || []
    });
    setIsEditModalOpen(true);
  };

  const handleCloseEditModal = useCallback(() => {
    if (isSubmittingEdit) return;
    setIsEditModalOpen(false);
    setEditingUser(null);
    setEditFormData(emptyUserFields);
  }, [isSubmittingEdit]);

  // Guardar cambios desde el modal emergente
  const handleSaveEditUser = async event => {
    event.preventDefault();
    if (!editingUser) return;

    if (!editFormData.fullName?.trim()) {
      Swal.fire({
        title: 'Campo requerido',
        text: 'El nombre completo es obligatorio.',
        icon: 'warning',
        confirmButtonColor: '#9333ea'
      });
      return;
    }

    setIsSubmittingEdit(true);
    try {
      await saveProfile(
        {
          fullName: editFormData.fullName.trim(),
          email: editFormData.email?.trim() || null,
          documentNumber: editFormData.documentNumber?.trim() || null,
          phone: editFormData.phone?.trim() || null
        },
        editingUser.id,
        editingUser.role
      );

      if (editingUser.role === 'teacher') {
        await saveTeacherSubjects(editingUser.id, editFormData.selectedSubjectIds || []);
      }

      await loadData();

      const isGuardian = editingUser.role === 'guardian';
      const updatedName = editFormData.fullName.trim();

      handleCloseEditModal();

      Swal.fire({
        title: isGuardian ? '¡Acudiente actualizado!' : '¡Docente actualizado!',
        text: `Los cambios para "${updatedName}" se guardaron exitosamente.`,
        icon: 'success',
        timer: 2000,
        showConfirmButton: false
      });
    } catch (error) {
      console.error('Error al actualizar usuario:', error);
      Swal.fire({
        title: 'Error al actualizar',
        text: formatErrorMessage(error),
        icon: 'error',
        confirmButtonColor: '#9333ea'
      });
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  const handleDeleteProfile = async (item, role) => {
    const isGuardian = role === 'guardian';
    const roleLabel = isGuardian ? 'al acudiente' : 'al docente';
    const itemName = item.name || item.full_name || 'este usuario';
    const safeItemName = escapeHtml(itemName);

    if (isGuardian) {
      const linkedStudents = students.filter(s => s.guardianId === item.id);
      if (linkedStudents.length > 0) {
        Swal.fire({
          title: 'No se puede eliminar',
          html: `<div class="text-left text-sm space-y-2">
            <p>El acudiente <b>${safeItemName}</b> tiene estudiantes a su cargo: <b>${escapeHtml(linkedStudents.map(s => s.name).join(', '))}</b>.</p>
            <p class="text-xs text-rose-500 font-medium">Reasigna el acudiente a estos estudiantes antes de eliminarlo.</p>
          </div>`,
          icon: 'warning',
          confirmButtonText: 'Entendido'
        });
        return;
      }
    } else {
      const directedCourses = grades.filter(g => g.directorId === item.id || g.director_id === item.id);
      if (directedCourses.length > 0) {
        Swal.fire({
          title: 'No se puede eliminar',
          html: `<div class="text-left text-sm space-y-2">
            <p>El docente <b>${safeItemName}</b> es director de curso de: <b>${escapeHtml(directedCourses.map(d => d.name).join(', '))}</b>.</p>
            <p class="text-xs text-rose-500 font-medium">Asigna otro director al curso antes de eliminar al docente.</p>
          </div>`,
          icon: 'warning',
          confirmButtonText: 'Entendido'
        });
        return;
      }
    }

    const result = await Swal.fire({
      title: `¿Eliminar ${roleLabel}?`,
      html: `¿Estás seguro de que deseas eliminar permanentemente a <b>${safeItemName}</b>?<br/><span class="text-xs text-rose-500 font-medium">Esta acción no se puede deshacer.</span>`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#e11d48',
      cancelButtonColor: '#94a3b8'
    });

    if (result.isConfirmed) {
      const ok = await run(async () => {
        await removeProfile(item.id, role);
      });
      if (ok) {
        Swal.fire({
          title: `${isGuardian ? 'Acudiente' : 'Docente'} eliminado`,
          text: `El perfil de ${itemName} fue eliminado correctamente.`,
          icon: 'success',
          timer: 2000,
          showConfirmButton: false
        });
      }
    }
  };

  // Creación exclusiva de nuevos usuarios desde el panel superior
  const handleCreateUser = async event => {
    event.preventDefault();
    // Este formulario solo se renderiza en la pestaña de acudientes de Comunidad Familiar
    const requestedRole = isFamily && familySubTab === 'guardians' ? 'guardian' : 'teacher';

    if (!createFormData.documentNumber.trim()) {
      setMessage('El número de documento (cédula) es obligatorio para asignar la contraseña inicial.');
      return;
    }

    if (createFormData.documentNumber.trim().length < 6) {
      setMessage('El número de documento debe tener al menos 6 dígitos para la contraseña.');
      return;
    }

    const generatedEmail = createFormData.email.trim()
      ? createFormData.email.trim().toLowerCase()
      : `${requestedRole}.${createFormData.documentNumber.trim()}@colegioejemplo.edu.co`;

    const ok = await run(async () => {
      const { data: createdUserId, error: rpcError } = await supabase.rpc('crear_usuario_por_admin', {
        p_full_name: createFormData.fullName.trim(),
        p_email: generatedEmail,
        p_document_number: createFormData.documentNumber.trim(),
        p_phone: createFormData.phone.trim() || null,
        p_role: requestedRole
      });

      if (rpcError) {
        if (
          rpcError.message?.includes('duplicate key') ||
          rpcError.message?.includes('unique constraint') ||
          rpcError.code === '23505'
        ) {
          throw rpcError;
        }
        if (rpcError.code === 'PGRST202' || rpcError.message?.includes('schema cache')) {
          throw new Error(
            'La función de base de datos "crear_usuario_por_admin" aún no está instalada en tu proyecto de Supabase.'
          );
        }
        throw rpcError;
      }

      // Si fue profesor y se marcaron materias asignadas: usar el UUID devuelto por el RPC
      // (el arreglo `teachers` de este closure aún no contiene al nuevo docente)
      if (requestedRole === 'teacher' && createdUserId && createFormData.selectedSubjectIds?.length > 0) {
        await saveTeacherSubjects(createdUserId, createFormData.selectedSubjectIds);
      }

      await loadData();
    });

    if (ok) {
      const createdName = createFormData.fullName.trim();
      setCreateFormData(emptyUserFields);
      Swal.fire({
        title: requestedRole === 'guardian' ? '¡Acudiente creado!' : '¡Docente creado!',
        text: `"${createdName}" ha sido registrado correctamente en el sistema.`,
        icon: 'success',
        timer: 2000,
        showConfirmButton: false
      });
    }
  };

  // Apertura del modal de edición de estudiante (código escolar y acudiente ineditables)
  const handleOpenEditStudentModal = item => {
    setEditingStudent({
      id: item.id,
      name: item.name
    });
    setEditStudentData({
      name: item.name || '',
      documentNumber: item.documentNumber || item.document_number || '',
      studentCode: item.studentCode || '',
      gradeId: item.gradeId || '',
      guardianId: item.guardianId || guardians.find(g => g.full_name === item.guardianName)?.id || '',
      guardianName: item.guardianName || '',
      status: item.status === 'Inactivo' || item.status === 'inactive' ? 'inactive' : 'active'
    });
    setIsEditStudentModalOpen(true);
  };

  const handleCloseEditStudentModal = useCallback(() => {
    if (isSubmittingStudentEdit) return;
    setIsEditStudentModalOpen(false);
    setEditingStudent(null);
    setEditStudentData(emptyStudent);
  }, [isSubmittingStudentEdit]);

  // Manejo de teclado (Escape) y scroll lock para los modales de edición y vinculación
  useEffect(() => {
    const isAnyModalOpen = isEditModalOpen || isEditStudentModalOpen || Boolean(linkingGuardian);
    if (!isAnyModalOpen) return undefined;
    const handleKeyDown = e => {
      if (e.key === 'Escape') {
        if (isEditModalOpen && !isSubmittingEdit) handleCloseEditModal();
        if (isEditStudentModalOpen && !isSubmittingStudentEdit) handleCloseEditStudentModal();
        if (linkingGuardian && !isLinkingStudent) handleCloseLinkStudentModal();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    isEditModalOpen,
    isSubmittingEdit,
    isEditStudentModalOpen,
    isSubmittingStudentEdit,
    linkingGuardian,
    isLinkingStudent,
    handleCloseEditModal,
    handleCloseEditStudentModal,
    handleCloseLinkStudentModal
  ]);

  // Guardar cambios del estudiante desde el modal emergente
  const handleSaveEditStudent = async event => {
    event.preventDefault();
    if (!editingStudent) return;

    if (!editStudentData.name?.trim()) {
      Swal.fire({
        title: 'Campo requerido',
        text: 'El nombre completo del estudiante es obligatorio.',
        icon: 'warning',
        confirmButtonColor: '#9333ea'
      });
      return;
    }

    if (!editStudentData.documentNumber?.trim()) {
      Swal.fire({
        title: 'Documento requerido',
        text: 'El número de documento (DNI) es obligatorio.',
        icon: 'warning',
        confirmButtonColor: '#9333ea'
      });
      return;
    }

    if (!editStudentData.gradeId) {
      Swal.fire({
        title: 'Curso requerido',
        text: 'Debes asignar un curso al estudiante.',
        icon: 'warning',
        confirmButtonColor: '#9333ea'
      });
      return;
    }

    setIsSubmittingStudentEdit(true);
    try {
      await saveStudent(
        {
          name: editStudentData.name.trim(),
          studentCode: editStudentData.studentCode, // Código institucional original ineditable
          documentNumber: editStudentData.documentNumber.trim(),
          gradeId: editStudentData.gradeId,
          guardianId: editStudentData.guardianId || null,
          status: editStudentData.status || 'active'
        },
        editingStudent.id
      );

      const updatedName = editStudentData.name.trim();
      handleCloseEditStudentModal();

      Swal.fire({
        title: '¡Estudiante actualizado!',
        text: `Los cambios para "${updatedName}" se guardaron exitosamente.`,
        icon: 'success',
        timer: 2000,
        showConfirmButton: false
      });
    } catch (error) {
      console.error('Error al actualizar estudiante:', error);
      Swal.fire({
        title: 'Error al actualizar',
        text: formatErrorMessage(error),
        icon: 'error',
        confirmButtonColor: '#9333ea'
      });
    } finally {
      setIsSubmittingStudentEdit(false);
    }
  };

  const handleDeleteStudent = async item => {
    const studentName = item.name || 'este estudiante';
    const result = await Swal.fire({
      title: '¿Eliminar estudiante?',
      html: `¿Estás seguro de que deseas eliminar a <b>${escapeHtml(studentName)}</b>?<br/><span class="text-xs text-rose-500 font-medium">Esta acción eliminará al alumno y sus notas vinculadas.</span>`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#e11d48',
      cancelButtonColor: '#94a3b8'
    });

    if (result.isConfirmed) {
      const ok = await run(async () => {
        await removeStudent(item.id);
      });
      if (ok) {
        Swal.fire({
          title: 'Estudiante eliminado',
          text: `"${studentName}" fue eliminado correctamente.`,
          icon: 'success',
          timer: 2000,
          showConfirmButton: false
        });
      }
    }
  };

  const handleRemoveSalon = async item => {
    const salonName = item.name || 'este salón';
    const assignedCourses = grades.filter(c => c.salonId === item.id || c.salon === item.name);
    const warningText = assignedCourses.length > 0
      ? `Actualmente está asignado a: <b>${assignedCourses.map(c => escapeHtml(c.name)).join(', ')}</b>. Los cursos quedarán sin aula asignada.`
      : 'Esta acción liberará el espacio físico en el plantel.';

    const result = await Swal.fire({
      title: '¿Eliminar salón?',
      html: `¿Estás seguro de que deseas eliminar <b>${escapeHtml(salonName)}</b>?<br/><span class="text-xs text-rose-500 font-medium">${warningText}</span>`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#e11d48',
      cancelButtonColor: '#94a3b8'
    });

    if (result.isConfirmed) {
      const ok = await run(async () => {
        await removeSalon(item.id);
      });
      if (ok) {
        Swal.fire({
          title: 'Salón eliminado',
          text: `"${salonName}" fue eliminado correctamente.`,
          icon: 'success',
          timer: 1800,
          showConfirmButton: false
        });
      }
    }
  };

  const handleRemoveGrado = async item => {
    const gradoName = item.name || 'este grado';
    const coursesInGrade = grades.filter(c => c.gradoId === item.id || c.grado_id === item.id);
    if (coursesInGrade.length > 0) {
      Swal.fire({
        title: 'No se puede eliminar',
        html: `El grado <b>${escapeHtml(gradoName)}</b> tiene <b>${coursesInGrade.length} curso(s)</b> vinculado(s):<br/><span class="text-xs text-slate-600">${coursesInGrade.map(c => escapeHtml(c.name)).join(', ')}</span>.<br/><br/><span class="text-xs text-purple-700 font-medium">Reasigna o elimina los cursos antes de borrar el grado.</span>`,
        icon: 'error'
      });
      return;
    }

    const result = await Swal.fire({
      title: '¿Eliminar grado?',
      html: `¿Estás seguro de que deseas eliminar el grado <b>${escapeHtml(gradoName)}</b>?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#e11d48',
      cancelButtonColor: '#94a3b8'
    });

    if (result.isConfirmed) {
      const ok = await run(async () => {
        await removeGrado(item.id);
      });
      if (ok) {
        Swal.fire({
          title: 'Grado eliminado',
          text: `"${gradoName}" fue eliminado correctamente.`,
          icon: 'success',
          timer: 1800,
          showConfirmButton: false
        });
      }
    }
  };

  const handleRemoveCourse = async item => {
    const courseName = item.name || `Sección ${item.section}`;
    const studentCount = item.totalStudents || 0;
    const warningText = studentCount > 0
      ? `Hay <b>${studentCount} estudiante(s)</b> matriculado(s) en este curso.`
      : 'Esta acción eliminará el curso institucional permanentemente.';

    const result = await Swal.fire({
      title: '¿Eliminar curso?',
      html: `¿Estás seguro de que deseas eliminar <b>${escapeHtml(courseName)}</b>?<br/><span class="text-xs text-rose-500 font-medium">${warningText}</span>`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#e11d48',
      cancelButtonColor: '#94a3b8'
    });

    if (result.isConfirmed) {
      const ok = await run(async () => {
        await removeCourse(item.id);
      });
      if (ok) {
        Swal.fire({
          title: 'Curso eliminado',
          text: `"${courseName}" fue eliminado correctamente.`,
          icon: 'success',
          timer: 1800,
          showConfirmButton: false
        });
      }
    }
  };

  // Handlers para modal de Salones
  const handleOpenCreateSalonModal = () => {
    setEditingSalon(null);
    setSalonFormData(emptySalon);
    setIsSalonModalOpen(true);
  };

  const handleOpenEditSalonModal = item => {
    setEditingSalon(item);
    setSalonFormData({
      name: item.name || '',
      building: item.building || ''
    });
    setIsSalonModalOpen(true);
  };

  const handleCloseSalonModal = () => {
    if (isSubmittingSalon) return;
    setIsSalonModalOpen(false);
    setEditingSalon(null);
    setSalonFormData(emptySalon);
  };

  const handleSaveSalon = async e => {
    e.preventDefault();
    if (!salonFormData.name?.trim() || !salonFormData.building?.trim()) return;
    setIsSubmittingSalon(true);
    try {
      const ok = await run(async () => {
        await saveSalon(salonFormData, editingSalon ? editingSalon.id : null);
      });
      if (ok) {
        setIsSalonModalOpen(false);
        setEditingSalon(null);
        setSalonFormData(emptySalon);
        Swal.fire({
          title: editingSalon ? 'Salón actualizado' : 'Salón creado',
          text: `"${salonFormData.name}" fue ${editingSalon ? 'actualizado' : 'creado'} exitosamente.`,
          icon: 'success',
          timer: 1800,
          showConfirmButton: false
        });
      }
    } finally {
      setIsSubmittingSalon(false);
    }
  };

  // Handlers para modal de Grados
  const handleOpenCreateGradoModal = () => {
    setEditingGrado(null);
    setGradoFormData(emptyGrado);
    setIsGradoModalOpen(true);
  };

  const handleOpenEditGradoModal = item => {
    setEditingGrado(item);
    setGradoFormData({
      name: item.name || '',
      numericLevel: item.numeric_level || item.numericLevel || ''
    });
    setIsGradoModalOpen(true);
  };

  const handleCloseGradoModal = () => {
    if (isSubmittingGrado) return;
    setIsGradoModalOpen(false);
    setEditingGrado(null);
    setGradoFormData(emptyGrado);
  };

  const handleSaveGrado = async e => {
    e.preventDefault();
    if (!gradoFormData.name?.trim() || !gradoFormData.numericLevel) return;
    setIsSubmittingGrado(true);
    try {
      const ok = await run(async () => {
        await saveGrado(gradoFormData, editingGrado ? editingGrado.id : null);
      });
      if (ok) {
        setIsGradoModalOpen(false);
        setEditingGrado(null);
        setGradoFormData(emptyGrado);
        Swal.fire({
          title: editingGrado ? 'Grado actualizado' : 'Grado creado',
          text: `"${gradoFormData.name}" fue ${editingGrado ? 'actualizado' : 'creado'} exitosamente.`,
          icon: 'success',
          timer: 1800,
          showConfirmButton: false
        });
      }
    } finally {
      setIsSubmittingGrado(false);
    }
  };

  // Handlers para modal de Cursos
  const handleOpenCreateCourseModal = () => {
    setEditingCourse(null);
    setCourseFormData({
      ...emptyCourse,
      gradoId: selectedGradeFilter !== 'all' ? selectedGradeFilter : ''
    });
    setIsCourseModalOpen(true);
  };

  const handleOpenEditCourseModal = item => {
    setEditingCourse(item);
    setCourseFormData({
      name: item.name || '',
      gradoId: item.gradoId || item.grado_id || '',
      section: item.section || '',
      salonId: item.salonId || item.salon_id || '',
      directorId: item.directorId || item.director_id || ''
    });
    setIsCourseModalOpen(true);
  };

  const handleCloseCourseModal = () => {
    if (isSubmittingCourse) return;
    setIsCourseModalOpen(false);
    setEditingCourse(null);
    setCourseFormData(emptyCourse);
  };

  const handleSaveCourse = async e => {
    e.preventDefault();
    if (!courseFormData.gradoId || !courseFormData.section?.trim() || !courseFormData.salonId) return;
    setIsSubmittingCourse(true);
    try {
      const ok = await run(async () => {
        await saveCourse(courseFormData, editingCourse ? editingCourse.id : null);
      });
      if (ok) {
        setIsCourseModalOpen(false);
        setEditingCourse(null);
        setCourseFormData(emptyCourse);
        Swal.fire({
          title: editingCourse ? 'Curso actualizado' : 'Curso creado',
          text: `Curso "${courseFormData.section}" fue ${editingCourse ? 'actualizado' : 'creado'} exitosamente.`,
          icon: 'success',
          timer: 1800,
          showConfirmButton: false
        });
      }
    } finally {
      setIsSubmittingCourse(false);
    }
  };

  return (
    <div className="space-y-5">
      {message && (
        <div
          className={`flex items-center justify-between rounded-2xl px-4 py-3 text-xs font-semibold ${message.includes('correctamente')
            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
            : 'bg-rose-50 text-rose-800 border border-rose-200'
            }`}
        >
          <span>{message}</span>
          <button
            type="button"
            onClick={() => setMessage('')}
            className="text-slate-400 hover:text-slate-600 font-bold ml-2"
          >
            ✕
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 w-full min-w-0 max-w-full">
        {/* ============================================================ */}
        {/* SELECTOR DE SUBSECCIONES (SALONES, CURSOS Y GRADOS) */}
        {/* ============================================================ */}
        {isSalones && (
          <BannerAdmin
            icon={Building2}
            category="Infraestructura y Espacios"
            title="Salones y Cursos"
            subtitle="Gestión de grados escolares, cursos asignados y salones físicos."
          >
            <PestanasBanner
              tabs={[
                { id: 'courses', label: `Cursos (${grades.length})` },
                { id: 'salones', label: `Salones Físicos (${salones.length})` },
                { id: 'grades', label: `Grados (${grados.length})` }
              ]}
              active={salonesSubTab}
              onChange={setSalonesSubTab}
            />
          </BannerAdmin>
        )}

        {/* ============================================================ */}
        {/* SALONES FÍSICOS (GRID DE TARJETAS Y FILTRO POR BLOQUE)       */}
        {/* ============================================================ */}
        {isSalones && salonesSubTab === 'salones' && (
          <section className="rounded-3xl border border-purple-100 bg-white p-4 sm:p-6 shadow-xs w-full min-w-0 max-w-full space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-purple-50">
              <div className="min-w-0 flex-1">
                <h3 className="font-black text-slate-900 text-base sm:text-lg flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-purple-600 shrink-0" />
                  <span>Directorio de Espacios y Salones Físicos</span>
                </h3>
              </div>
              <button
                type="button"
                onClick={handleOpenCreateSalonModal}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 bg-purple-600 hover:bg-purple-700 text-white shadow-xs hover:shadow-md"
                aria-label="Crear nuevo salón"
              >
                <Plus className="h-4 w-4" />
                <span>Nuevo Salón</span>
              </button>
            </div>

            {/* Selector Segmentado de Bloques / Pisos (Estilo Píldoras, desplazable en móvil) */}
            <div className="flex items-center gap-1.5 p-1 bg-purple-50/70 rounded-2xl border border-purple-100 w-full sm:w-fit overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedBuildingFilter('all')}
                className={`shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${selectedBuildingFilter === 'all'
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-purple-700'
                  }`}
              >
                Todos ({salones.length})
              </button>
              {uniqueBuildings.map(b => {
                const count = salones.filter(s => s.building && s.building.trim() === b).length;
                return (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setSelectedBuildingFilter(b)}
                    className={`shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${selectedBuildingFilter === b
                      ? 'bg-purple-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-purple-700'
                      }`}
                  >
                    {b} ({count})
                  </button>
                );
              })}
              {salones.some(s => !s.building || !s.building.trim()) && (
                <button
                  type="button"
                  onClick={() => setSelectedBuildingFilter('unassigned')}
                  className={`shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${selectedBuildingFilter === 'unassigned'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-purple-700'
                    }`}
                >
                  Sin Bloque ({salones.filter(s => !s.building || !s.building.trim()).length})
                </button>
              )}
            </div>

            {/* Grid de Tarjetas de Salones Físicos */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredSalones.map(item => {
                const assignedCourses = grades.filter(
                  c => c.salonId === item.id || c.salon === item.name
                );

                return (
                  <div
                    key={item.id}
                    className="bg-white rounded-3xl border border-purple-100/90 p-5 shadow-xs hover:border-purple-300 hover:shadow-md transition-all flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">

                          <h4 className="text-lg font-black text-slate-900 truncate">
                            {item.name}
                          </h4>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenEditSalonModal(item)}
                            className="p-1.5 rounded-xl text-purple-700 hover:bg-purple-100 transition-colors cursor-pointer"
                            title="Editar salón"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveSalon(item)}
                            className="p-1.5 rounded-xl text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            title="Eliminar salón"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {/* Detalles: Ubicación y Capacidad / Asignación */}
                      <div className="space-y-2 pt-2 border-t border-purple-50 text-xs">
                        <div className="flex items-center gap-2 text-slate-600 bg-slate-50 p-2.5 rounded-2xl">
                          <MapPin className="w-4 h-4 text-purple-600 shrink-0" />
                          <div className="min-w-0">
                            <span className="text-[10px] uppercase font-bold text-slate-400 block">Ubicación</span>
                            <span className="font-bold text-slate-800 truncate block">
                              {item.building ? `${item.building}` : 'Ubicación estándar'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 text-slate-600 bg-slate-50 p-2.5 rounded-2xl">
                          <Users className="w-4 h-4 text-purple-600 shrink-0" />
                          <div className="min-w-0">
                            <span className="text-[10px] uppercase font-bold text-slate-400 block">Asignación</span>
                            <span className="font-bold text-slate-800 truncate block">
                              {assignedCourses.length > 0
                                ? `Curso asignado: ${assignedCourses.map(c => c.name).join(', ')}`
                                : ''}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>


                  </div>
                );
              })}
            </div>

            {filteredSalones.length === 0 && (
              <div className="py-12 text-center space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center mx-auto">
                  <Building2 className="w-6 h-6" />
                </div>
                <p className="font-bold text-slate-800 text-sm">No hay salones registrados en este bloque</p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Haz clic en "+ Nuevo Salón" o selecciona otro bloque en las píldoras superiores.
                </p>
              </div>
            )}
          </section>
        )}

        {/* ============================================================ */}
        {/* GRADOS (GRID DE TARJETAS Y DATOS AGREGADOS)                   */}
        {/* ============================================================ */}
        {isSalones && salonesSubTab === 'grades' && (
          <section className="rounded-3xl border border-purple-100 bg-white p-4 sm:p-6 shadow-xs w-full min-w-0 max-w-full space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-purple-50">
              <div className="min-w-0 flex-1">
                <h3 className="font-black text-slate-900 text-base sm:text-lg flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-purple-600 shrink-0" />
                  <span>Niveles y Grados Académicos</span>
                </h3>
              </div>
              <button
                type="button"
                onClick={handleOpenCreateGradoModal}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 bg-purple-600 hover:bg-purple-700 text-white shadow-xs hover:shadow-md"
                aria-label="Crear nuevo grado"
              >
                <Plus className="h-4 w-4" />
                <span>Nuevo Grado</span>
              </button>
            </div>

            {/* Grid de Tarjetas de Grados Académicos */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {grados.map(item => {
                const coursesInGrade = grades.filter(
                  c => c.gradoId === item.id || c.grado_id === item.id
                );
                const studentsInGrade = students.filter(
                  s =>
                    s.gradeId === item.id ||
                    s.grade_id === item.id ||
                    coursesInGrade.some(c => c.id === s.courseId || c.id === s.course_id)
                );
                const totalAlumnos =
                  coursesInGrade.reduce((acc, c) => acc + (c.totalStudents || 0), 0) ||
                  studentsInGrade.length;

                return (
                  <div
                    key={item.id}
                    className="bg-white rounded-3xl border border-purple-100/90 p-5 shadow-xs hover:border-purple-300 hover:shadow-md transition-all flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">

                          <h4 className="text-lg font-black text-slate-900 truncate">
                            {item.name}
                          </h4>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenEditGradoModal(item)}
                            className="p-1.5 rounded-xl text-purple-700 hover:bg-purple-100 transition-colors cursor-pointer"
                            title="Editar grado"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveGrado(item)}
                            className="p-1.5 rounded-xl text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            title="Eliminar grado"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {/* Detalles: Cursos y Total Alumnos */}
                      <div className="space-y-2 pt-2 border-t border-purple-50 text-xs">
                        <div className="flex items-center gap-2 text-slate-600 bg-slate-50 p-2.5 rounded-2xl">
                          <Building2 className="w-4 h-4 text-purple-600 shrink-0" />
                          <div className="min-w-0">
                            <span className="text-[10px] uppercase font-bold text-slate-400 block">Cursos Vinculados</span>
                            <span className="font-bold text-slate-800 truncate block">
                              {coursesInGrade.length > 0
                                ? `Cursos vinculados: ${coursesInGrade.length}`
                                : 'Sin cursos registrados'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 text-slate-600 bg-slate-50 p-2.5 rounded-2xl">
                          <Users className="w-4 h-4 text-purple-600 shrink-0" />
                          <div className="min-w-0">
                            <span className="text-[10px] uppercase font-bold text-slate-400 block">Total Estudiantes</span>
                            <span className="font-bold text-slate-800 truncate block">
                              Total matriculados: {totalAlumnos} alumnos
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-purple-50 flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedGradeFilter(item.id);
                          setSalonesSubTab('courses');
                        }}
                        className="text-purple-700 hover:text-purple-900 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <span>Ver Cursos del Grado →</span>
                      </button>

                    </div>
                  </div>
                );
              })}
            </div>

            {grados.length === 0 && (
              <div className="py-12 text-center space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center mx-auto">
                  <GraduationCap className="w-6 h-6" />
                </div>
                <p className="font-bold text-slate-800 text-sm">No hay grados registrados</p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Haz clic en "+ Nuevo Grado" para registrar el primer nivel de escolaridad.
                </p>
              </div>
            )}
          </section>
        )}

        {/* ============================================================ */}
        {/* CURSOS (JERARQUÍA VISUAL CON SELECTOR SEGMENTADO Y TARJETAS) */}
        {/* ============================================================ */}
        {isSalones && salonesSubTab === 'courses' && (
          <section className="rounded-3xl border border-purple-100 bg-white p-4 sm:p-6 shadow-xs w-full min-w-0 max-w-full space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-purple-50">
              <div className="min-w-0 flex-1">
                <h3 className="font-black text-slate-900 text-base sm:text-lg flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-purple-600 shrink-0" />
                  <span>Directorio de Cursos y Salones</span>
                </h3>
              </div>
              <button
                type="button"
                onClick={handleOpenCreateCourseModal}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 bg-purple-600 hover:bg-purple-700 text-white shadow-xs hover:shadow-md"
                aria-label="Crear nuevo curso"
              >
                <Plus className="h-4 w-4" />
                <span>Nuevo Curso</span>
              </button>
            </div>

            {/* Selector Segmentado de Grados / Niveles (Estilo Píldoras, desplazable en móvil) */}
            <div className="flex items-center gap-1.5 p-1 bg-purple-50/70 rounded-2xl border border-purple-100 w-full sm:w-fit overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedGradeFilter('all')}
                className={`shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${selectedGradeFilter === 'all'
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-purple-700'
                  }`}
              >
                Todos ({grades.length})
              </button>
              {grados.map(g => {
                const countInGrade = grades.filter(c => c.gradoId === g.id || c.grado_id === g.id).length;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSelectedGradeFilter(g.id)}
                    className={`shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${selectedGradeFilter === g.id
                      ? 'bg-purple-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-purple-700'
                      }`}
                  >
                    {g.name} ({countInGrade})
                  </button>
                );
              })}
            </div>

            {/* Tarjetas Modernas de Cursos */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredCourses.map(item => {
                const salonObj = salones.find(s => s.id === item.salonId);
                const directorObj = teachers.find(t => t.id === item.directorId);

                return (
                  <div
                    key={item.id}
                    className="bg-white rounded-3xl border border-purple-100/90 p-5 shadow-xs hover:border-purple-300 hover:shadow-md transition-all flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">

                          <h4 className="text-lg font-black text-slate-900 truncate flex items-center gap-2">
                            <span>{item.name}</span>

                          </h4>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenEditCourseModal(item)}
                            className="p-1.5 rounded-xl text-purple-700 hover:bg-purple-100 transition-colors cursor-pointer"
                            title="Editar curso"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveCourse(item)}
                            className="p-1.5 rounded-xl text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            title="Eliminar curso"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {/* Detalles: Aula, Capacidad y Director */}
                      <div className="space-y-2 pt-2 border-t border-purple-50 text-xs">
                        <div className="flex items-center gap-2 text-slate-600 bg-slate-50 p-2.5 rounded-2xl">
                          <Building2 className="w-4 h-4 text-purple-600 shrink-0" />
                          <div className="min-w-0">
                            <span className="text-[10px] uppercase font-bold text-slate-400 block">Salón</span>
                            <span className="font-bold text-slate-800 truncate block">
                              {item.salon || 'Sin aula asignada'} {salonObj?.building ? `(${salonObj.building})` : ''}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 text-slate-600 bg-slate-50 p-2.5 rounded-2xl">
                          <Users className="w-4 h-4 text-purple-600 shrink-0" />
                          <div className="min-w-0">
                            <span className="text-[10px] uppercase font-bold text-slate-400 block">Estudiantes Matriculados</span>
                            <span className="font-bold text-slate-800 truncate block">
                              {item.totalStudents || 0} alumnos
                            </span>
                          </div>
                        </div>

                        {directorObj && (
                          <div className="flex items-center gap-2 text-slate-600 bg-slate-50 p-2.5 rounded-2xl">
                            <GraduationCap className="w-4 h-4 text-purple-600 shrink-0" />
                            <div className="min-w-0">
                              <span className="text-[10px] uppercase font-bold text-slate-400 block">Director de Grupo</span>
                              <span className="font-bold text-slate-800 truncate block">
                                {directorObj.name}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>


                  </div>
                );
              })}
            </div>

            {filteredCourses.length === 0 && (
              <div className="py-12 text-center space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center mx-auto">
                  <Building2 className="w-6 h-6" />
                </div>
                <p className="font-bold text-slate-800 text-sm">No hay cursos registrados en este grado escolar</p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Activa el modo de edición para crear un nuevo curso o selecciona otro nivel en las píldoras superiores.
                </p>
              </div>
            )}
          </section>
        )}

        {/* ============================================================ */}
        {/* MATERIAS Y ASIGNACIONES (PLAN DE ESTUDIOS)                    */}
        {/* ============================================================ */}
        {isSubjects && (
          <div className="space-y-6 w-full min-w-0 max-w-full">
            <BannerAdmin
              icon={BookOpen}
              category="Estructura Curricular"
              title="Plan de Estudios"
              subtitle="Asignaturas oficiales, intensidad horaria y metodología evaluativa."
            >
              <button
                type="button"
                onClick={() => onOpenGradingModal?.()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-purple-100 hover:text-white border border-white/15 font-bold text-xs backdrop-blur-xs transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Escala de Calificación</span>
              </button>
            </BannerAdmin>

            <section className="rounded-3xl border border-purple-100 bg-white p-4 sm:p-6 shadow-xs w-full min-w-0 max-w-full space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-purple-50">
                <h3 className="font-black text-slate-900 text-base sm:text-lg flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-purple-600 shrink-0" />
                  <span>Asignaturas Registradas ({subjects.length})</span>
                </h3>
                <button
                  type="button"
                  onClick={toggleEditing}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-xs transition-all cursor-pointer shrink-0"
                  aria-label="Nueva materia"
                >
                  {isEditing ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  <span>{isEditing ? 'Cerrar' : 'Nueva Materia'}</span>
                </button>
              </div>

              {/* Formulario de materia: UN SOLO INPUT DE TEXTO y validación de unicidad */}
              {isEditing && (
                <form
                  onSubmit={handleSubjectSubmit}
                  className="space-y-3 p-4 rounded-2xl bg-purple-50/50 border border-purple-100 mb-4"
                >
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Nombre de la materia *</label>
                    <input
                      required
                      placeholder="Ej: Matemáticas, Ciencias Naturales, Idioma Extranjero..."
                      value={subject.name}
                      onChange={event => setSubject({ ...subject, name: event.target.value })}
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-sm bg-white focus:outline-hidden focus:ring-2 focus:ring-purple-500 ${isSubjectDuplicate ? 'border-rose-300 ring-2 ring-rose-100' : 'border-slate-200'
                        }`}
                    />
                    {isSubjectDuplicate && (
                      <p className="mt-1.5 text-xs text-rose-600 font-semibold flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Ya existe una materia registrada con este nombre (insensible a mayúsculas/minúsculas).
                      </p>
                    )}
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    {editing?.type === 'subject' && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(null);
                          setSubject(emptySubject);
                        }}
                        className="rounded-xl px-3 py-2 text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={isSubjectDuplicate || !subject.name.trim()}
                      className="flex items-center gap-2 rounded-xl bg-purple-600 px-4 py-2 text-xs font-bold text-white hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-xs"
                    >
                      <Save className="h-4 w-4" />
                      {editing?.type === 'subject' ? 'Actualizar materia' : 'Guardar materia'}
                    </button>
                  </div>
                </form>
              )}

              {/* Lista de materias registradas con icono estándar (sin colisión de texto) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full min-w-0">
                {subjects.map(item => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-2xl bg-slate-50 px-3.5 py-2.5 border border-slate-200/70 hover:bg-purple-50/30 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-2xl bg-purple-100 flex items-center justify-center text-purple-700 shrink-0">
                        <BookOpen className="w-4 h-4" />
                      </div>
                      <span className="text-sm font-bold text-slate-800 truncate">{item.name}</span>
                    </div>
                    {isEditing && (
                      <span className="flex gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSubject({ name: item.name, icon: item.icon, color: item.color });
                            setEditing({ type: 'subject', id: item.id });
                          }}
                          className="rounded-lg p-1.5 text-purple-700 hover:bg-purple-100 cursor-pointer"
                          aria-label="Editar materia"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => run(() => removeSubject(item.id))}
                          className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                          aria-label="Eliminar materia"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </span>
                    )}
                  </div>
                ))}
              </div>


            </section>
          </div>
        )}

        {/* ============================================================ */}
        {/* PLANTA DOCENTE (CREACIÓN, EDICIÓN Y ESPECIALIDADES)          */}
        {/* ============================================================ */}
        {isTeachers && (
          <section className="w-full min-w-0 max-w-full">
            <GestionDocentes />
          </section>
        )}

        {/* ============================================================ */}
        {/* CARGA ACADÉMICA / GESTIÓN ACADÉMICA                          */}
        {/* ============================================================ */}
        {isAcademicLoad && (
          <section className="w-full min-w-0 max-w-full">
            <GestionCargaAcademica />
          </section>
        )}

        {/* ============================================================ */}
        {/* HORARIOS (VISTA INTERACTIVA SEMANAL) */}
        {/* ============================================================ */}
        {isSchedule && (
          <section className="w-full min-w-0 max-w-full overflow-hidden">
            <EditorHorarioSemanal onNavigateToTeachers={() => onTabChange?.('docentes')} />
          </section>
        )}

        {/* ============================================================ */}
        {/* BOLETINES Y PERÍODOS ACADÉMICOS (RUST PDF + CONFIGURACIÓN)   */}
        {/* ============================================================ */}
        {isReportCard && (
          <section className="w-full min-w-0 max-w-full">
            <EditorConfiguracionBoletin />
          </section>
        )}

        {/* ============================================================ */}
        {/* COMUNIDAD FAMILIAR (ESTUDIANTES Y ACUDIENTES UNIFICADOS)    */}
        {/* ============================================================ */}
        {isFamily && (
          <div className="space-y-5 w-full min-w-0 max-w-full">
          <BannerAdmin
            icon={Users}
            category="Estudiantes y Acudientes"
            title="Comunidad Familiar"
            subtitle="Directorio unificado de estudiantes matriculados y acudientes vinculados."
          >
            <PestanasBanner
              tabs={[
                { id: 'students', label: `Estudiantes (${students.length})`, icon: GraduationCap },
                { id: 'guardians', label: `Acudientes (${guardians.length})`, icon: Users }
              ]}
              active={familySubTab}
              onChange={setFamilySubTab}
            />
          </BannerAdmin>
          <section className="rounded-3xl border border-purple-100 bg-white p-4 sm:p-6 shadow-xs w-full min-w-0 max-w-full space-y-5">

            {/* PESTAÑA 1: ESTUDIANTES */}
            {familySubTab === 'students' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Buscar por alumno, código, grado o acudiente..."
                      value={studentSearch}
                      onChange={e => setStudentSearch(e.target.value)}
                      className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenEnrollment?.()}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-xs transition-all cursor-pointer shrink-0"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Nuevo Estudiante</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start w-full min-w-0">
                  {filteredStudents.map(item => (
                    <div
                      key={item.id}
                      className="rounded-2xl bg-slate-50/70 border border-slate-200/80 p-4 flex items-start justify-between gap-3 hover:border-purple-300 hover:bg-white transition-all shadow-2xs min-w-0 overflow-hidden"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                          <h4 className="text-sm font-black text-slate-900 truncate" title={item.name}>{item.name}</h4>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${item.status === 'inactive' || item.status === 'Inactivo'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-emerald-100 text-emerald-800'
                              }`}
                          >
                            {item.status === 'inactive' || item.status === 'Inactivo' ? 'Inactivo' : 'Activo'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 min-w-0">
                          {item.studentCode && (
                            <span className="text-purple-900 bg-purple-100/80 px-2 py-0.5 rounded-md text-[11px] font-bold shrink-0">
                              {item.studentCode}
                            </span>
                          )}
                          <span className="font-semibold text-slate-700 truncate">· {item.gradeName || 'Sin curso'}</span>
                        </div>

                        <p className="text-xs text-slate-500 flex items-center gap-1.5 pt-0.5 min-w-0">
                          <User className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                          <span className="truncate">Acudiente: <strong className="text-slate-700 font-semibold">{item.guardianName && item.guardianName !== 'Sin acudiente' ? item.guardianName : 'Sin acudiente vinculado'}</strong></span>
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenEditStudentModal(item)}
                          className="p-1.5 rounded-xl text-purple-700 hover:bg-purple-100 transition-colors cursor-pointer"
                          aria-label={`Editar ${item.name}`}
                          title="Editar estudiante"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteStudent(item)}
                          className="p-1.5 rounded-xl text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          aria-label={`Eliminar ${item.name}`}
                          title="Eliminar estudiante"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {filteredStudents.length === 0 && (
                  <div className="py-12 text-center text-xs text-slate-500">
                    No se encontraron estudiantes que coincidan con la búsqueda.
                  </div>
                )}
              </div>
            )}

            {/* PESTAÑA 2: ACUDIENTES */}
            {familySubTab === 'guardians' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Buscar por acudiente, cédula o teléfono..."
                      value={guardianSearch}
                      onChange={e => setGuardianSearch(e.target.value)}
                      className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={toggleEditing}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-xs transition-all cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{isEditing ? 'Cerrar Registro' : 'Registrar Acudiente'}</span>
                  </button>
                </div>

                {/* Formulario de registro de nuevo acudiente */}
                {isEditing && (
                  <form onSubmit={handleCreateUser} className="p-4 rounded-2xl bg-purple-50/70 border border-purple-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1">Nombre completo *</label>
                      <input
                        required
                        placeholder="Ej. Martha Gómez"
                        value={createFormData.fullName}
                        onChange={e => setCreateFormData(prev => ({ ...prev, fullName: e.target.value }))}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 w-full focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Cédula (CC) *</label>
                      <input
                        required
                        placeholder="Número de cédula (mín. 6 dígitos)"
                        value={createFormData.documentNumber}
                        onChange={e => setCreateFormData(prev => ({ ...prev, documentNumber: e.target.value }))}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 w-full focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Teléfono</label>
                      <input
                        placeholder="Ej. +57 310 123 4567"
                        value={createFormData.phone}
                        onChange={e => setCreateFormData(prev => ({ ...prev, phone: e.target.value }))}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 w-full focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1">Correo electrónico</label>
                      <input
                        type="email"
                        placeholder="martha@correo.com"
                        value={createFormData.email}
                        onChange={e => setCreateFormData(prev => ({ ...prev, email: e.target.value }))}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 w-full focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                      />
                    </div>
                    <div className="sm:col-span-2 flex items-end justify-end">
                      <button
                        type="submit"
                        className="w-full sm:w-auto px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
                      >
                        Guardar Acudiente
                      </button>
                    </div>
                  </form>
                )}

                {/* Directorio de acudientes registrados */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start w-full min-w-0">
                  {filteredGuardians.map(item => {
                    const linked = students.filter(s => s.guardianId === item.id);
                    const isExpanded = expandedGuardianIds.has(item.id);

                    return (
                      <div
                        key={item.id}
                        className="rounded-2xl bg-slate-50/70 border border-slate-200/80 p-4 sm:p-5 flex flex-col justify-between space-y-3 hover:border-purple-300 hover:bg-white transition-all shadow-2xs min-w-0 overflow-hidden"
                      >
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <div className="min-w-0 flex-1 space-y-2">
                            <h4 className="text-sm font-black text-slate-900 truncate" title={item.name || item.full_name}>
                              {item.name || item.full_name}
                            </h4>

                            <div className="space-y-1 text-xs text-slate-600 min-w-0">
                              <div className="flex items-center gap-2 min-w-0">
                                <CreditCard className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                                <span className="font-semibold text-slate-700 truncate">
                                  CC: {item.documentNumber || item.document_number || 'Sin CC'}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 min-w-0">
                                <Phone className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                                <span className="font-medium text-slate-600 truncate">
                                  {item.phone || 'Sin teléfono'}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 min-w-0">
                                <Mail className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                                <span
                                  className="font-medium text-slate-600 truncate max-w-full"
                                  title={item.email || 'Sin correo'}
                                >
                                  {item.email || 'Sin correo'}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleOpenEditUserModal(item, 'guardian')}
                              className="p-1.5 rounded-xl text-purple-700 hover:bg-purple-100 transition-colors cursor-pointer"
                              title="Editar acudiente"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteProfile(item, 'guardian')}
                              className="p-1.5 rounded-xl text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Eliminar acudiente"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Acordeón desplegable de estudiantes a su cargo */}
                        <div className="pt-2.5 border-t border-slate-200/60 min-w-0">
                          <button
                            type="button"
                            onClick={() => toggleGuardianExpand(item.id)}
                            aria-expanded={isExpanded}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-white/80 hover:bg-purple-50/70 border border-slate-200/70 hover:border-purple-200 transition-all cursor-pointer group"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <GraduationCap className="w-4 h-4 text-purple-600 shrink-0" />
                              <span className="text-xs font-bold text-slate-700 group-hover:text-purple-900 transition-colors">
                                Alumnos a su cargo
                              </span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                                  linked.length > 0
                                    ? 'bg-purple-100 text-purple-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {linked.length > 0 ? linked.length : 'Sin alumnos (0)'}
                              </span>
                            </div>
                            <ChevronDown
                              className={`w-4 h-4 text-slate-400 group-hover:text-purple-600 shrink-0 transition-transform duration-200 ${
                                isExpanded ? 'rotate-180 text-purple-600' : ''
                              }`}
                            />
                          </button>

                          {isExpanded && (
                            <div className="mt-2.5 pt-2.5 border-t border-slate-100 space-y-2.5 animate-in fade-in duration-150 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                {linked.length > 0 ? (
                                  linked.map(s => (
                                    <span
                                      key={s.id}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-purple-100 text-purple-900 text-xs font-bold max-w-full min-w-0"
                                    >
                                      <GraduationCap className="w-3.5 h-3.5 text-purple-700 shrink-0" />
                                      <span className="truncate">{s.name} ({s.gradeName || 'Sin curso'})</span>
                                      <button
                                        type="button"
                                        onClick={e => {
                                          e.stopPropagation();
                                          handleUnlinkStudent(s.id);
                                        }}
                                        className="text-purple-400 hover:text-rose-600 font-bold ml-1 cursor-pointer transition-colors shrink-0"
                                        title="Desvincular este estudiante"
                                      >
                                        ✕
                                      </button>
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-xs text-amber-700 bg-amber-50 px-2.5 py-1 rounded-xl border border-amber-200 font-medium">
                                    Sin estudiantes vinculados actualmente
                                  </span>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => handleOpenLinkStudentModal(item)}
                                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 hover:text-purple-800 border border-purple-200/80 font-bold text-xs shadow-2xs transition-all cursor-pointer hover:border-purple-300"
                                title="Buscar y vincular estudiante por nombre o DNI"
                              >
                                <UserPlus className="w-3.5 h-3.5 shrink-0" />
                                <span>+ Seleccionar estudiante...</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {filteredGuardians.length === 0 && (
                  <div className="py-12 text-center text-xs text-slate-500">
                    No se encontraron acudientes que coincidan con la búsqueda.
                  </div>
                )}
              </div>
            )}
          </section>
          </div>
        )}

        <ModalesEntidadesAdmin
          isEditModalOpen={isEditModalOpen}
          editingUser={editingUser}
          handleCloseEditModal={handleCloseEditModal}
          isSubmittingEdit={isSubmittingEdit}
          handleSaveEditUser={handleSaveEditUser}
          editFormData={editFormData}
          setEditFormData={setEditFormData}
          subjects={subjects}
          isEditStudentModalOpen={isEditStudentModalOpen}
          editingStudent={editingStudent}
          handleCloseEditStudentModal={handleCloseEditStudentModal}
          isSubmittingStudentEdit={isSubmittingStudentEdit}
          handleSaveEditStudent={handleSaveEditStudent}
          editStudentData={editStudentData}
          setEditStudentData={setEditStudentData}
          grades={grades}
          guardianDisplayNameForStudentEdit={guardianDisplayNameForStudentEdit}
          linkedGuardianForStudentEdit={linkedGuardianForStudentEdit}
          setFamilySubTab={setFamilySubTab}
          linkingGuardian={linkingGuardian}
          handleCloseLinkStudentModal={handleCloseLinkStudentModal}
          isLinkingStudent={isLinkingStudent}
          linkStudentSearch={linkStudentSearch}
          setLinkStudentSearch={setLinkStudentSearch}
          linkStudentFilter={linkStudentFilter}
          setLinkStudentFilter={setLinkStudentFilter}
          modalCounts={modalCounts}
          modalFilteredStudents={modalFilteredStudents}
          handleUnlinkStudent={handleUnlinkStudent}
          handleConfirmLinkStudent={handleConfirmLinkStudent}
          students={students}
          isSalonModalOpen={isSalonModalOpen}
          handleCloseSalonModal={handleCloseSalonModal}
          editingSalon={editingSalon}
          isSubmittingSalon={isSubmittingSalon}
          handleSaveSalon={handleSaveSalon}
          salonFormData={salonFormData}
          setSalonFormData={setSalonFormData}
          isGradoModalOpen={isGradoModalOpen}
          handleCloseGradoModal={handleCloseGradoModal}
          editingGrado={editingGrado}
          isSubmittingGrado={isSubmittingGrado}
          handleSaveGrado={handleSaveGrado}
          gradoFormData={gradoFormData}
          setGradoFormData={setGradoFormData}
          isCourseModalOpen={isCourseModalOpen}
          handleCloseCourseModal={handleCloseCourseModal}
          editingCourse={editingCourse}
          isSubmittingCourse={isSubmittingCourse}
          handleSaveCourse={handleSaveCourse}
          courseFormData={courseFormData}
          setCourseFormData={setCourseFormData}
          grados={grados}
          salones={salones}
          teachers={teachers}
        />
      </div>
    </div>
  );
}
